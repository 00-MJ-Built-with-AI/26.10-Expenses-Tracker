"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { toBaseAmount } from "@/lib/fx";
import { isValidAmount, MAX_MINOR } from "@/lib/money";
import { adjustDebt } from "@/lib/debts";
import { requireWrite } from "@/lib/workspace";
import { tracked } from "@/lib/tracked";
import { TRANSACTION_TYPES } from "@/lib/enums";

const plainDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "invalid date");

const transactionSchema = z.object({
  type: z.enum(TRANSACTION_TYPES),
  /** Minor units. The client converts before sending; never a float. */
  amount: z.number().int().positive().max(MAX_MINOR),
  date: plainDate,
  accountId: z.string().min(1),
  toAccountId: z.string().min(1).nullable().optional(),
  areaId: z.string().min(1).nullable().optional(),
  categoryId: z.string().min(1).nullable().optional(),
  payee: z.string().trim().max(120).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
});

export type TransactionInput = z.infer<typeof transactionSchema>;
export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

function revalidateEverything() {
  // Balances and summaries appear on nearly every screen, so a write
  // invalidates the layout rather than trying to enumerate pages.
  revalidatePath("/", "layout");
}

export async function createTransaction(raw: unknown): Promise<ActionResult<{ id: string }>> {
  return tracked<ActionResult<{ id: string }>>("create", "Transaction", async () => {
    const parsed = transactionSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }
    const input = parsed.data;

    if (input.type === "transfer") {
      if (!input.toAccountId) return { ok: false, error: "Pick a destination account." };
      if (input.toAccountId === input.accountId) return { ok: false, error: "Pick two different accounts." };
    }

    const { workspace } = await requireWrite();

    const account = await db.account.findFirst({
      where: { id: input.accountId, workspaceId: workspace.id },
      select: { currency: true },
    });
    if (!account) return { ok: false, error: "Account not found." };

    const { baseAmount, fxRate } = await toBaseAmount(
      workspace.id,
      input.amount,
      account.currency,
      workspace.currency,
      input.date,
    );

    if (!isValidAmount(baseAmount)) return { ok: false, error: "That amount is too large." };

    const created = await db.transaction.create({
      data: {
        workspaceId: workspace.id,
        type: input.type,
        amount: input.amount,
        currency: account.currency,
        baseAmount,
        fxRate,
        date: input.date,
        accountId: input.accountId,
        toAccountId: input.type === "transfer" ? input.toAccountId : null,
        // Transfers move money between your own accounts — they are not spending,
        // so they carry no category and never appear in category reports.
        areaId: input.type === "transfer" ? null : (input.areaId ?? null),
        categoryId: input.type === "transfer" ? null : (input.categoryId ?? null),
        payee: input.payee || null,
        note: input.note || null,
      },
      select: { id: true },
    });

    revalidateEverything();
    return { ok: true, data: created };
  });
}

export async function updateTransaction(id: string, raw: unknown): Promise<ActionResult<{ id: string }>> {
  return tracked<ActionResult<{ id: string }>>("update", "Transaction", async () => {
    const parsed = transactionSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }
    const input = parsed.data;

    const { workspace } = await requireWrite();
    const existing = await db.transaction.findFirst({
      where: { id, workspaceId: workspace.id },
      select: { id: true, amount: true, debtId: true },
    });
    if (!existing) return { ok: false, error: "Transaction not found." };

    if (input.type === "transfer" && input.toAccountId === input.accountId) {
      return { ok: false, error: "Pick two different accounts." };
    }

    const account = await db.account.findFirst({
      where: { id: input.accountId, workspaceId: workspace.id },
      select: { currency: true },
    });
    if (!account) return { ok: false, error: "Account not found." };

    const { baseAmount, fxRate } = await toBaseAmount(
      workspace.id,
      input.amount,
      account.currency,
      workspace.currency,
      input.date,
    );

    await db.transaction.update({
      where: { id },
      data: {
        type: input.type,
        amount: input.amount,
        currency: account.currency,
        baseAmount,
        fxRate,
        date: input.date,
        accountId: input.accountId,
        toAccountId: input.type === "transfer" ? (input.toAccountId ?? null) : null,
        areaId: input.type === "transfer" ? null : (input.areaId ?? null),
        categoryId: input.type === "transfer" ? null : (input.categoryId ?? null),
        payee: input.payee || null,
        note: input.note || null,
      },
    });
    await adjustDebt(db, existing.debtId, input.amount - existing.amount, input.date);

    revalidateEverything();
    return { ok: true, data: { id } };
  });
}

/**
 * Just the amount — for editing straight in the list without opening the full
 * editor. Everything else about the transaction is left exactly as it was.
 */
export async function updateTransactionAmount(
  id: string,
  amount: number,
): Promise<ActionResult<{ id: string }>> {
  return tracked<ActionResult<{ id: string }>>("update", "Transaction", async () => {
    const parsed = z.number().int().positive().max(MAX_MINOR).safeParse(amount);
    if (!parsed.success) return { ok: false, error: "Enter a valid amount." };

    const { workspace } = await requireWrite();
    const existing = await db.transaction.findFirst({
      where: { id, workspaceId: workspace.id },
      select: { id: true, amount: true, debtId: true, currency: true, date: true },
    });
    if (!existing) return { ok: false, error: "Transaction not found." };

    // baseAmount has to be re-derived, not copied — they differ whenever the
    // account's currency isn't the workspace's.
    const { baseAmount, fxRate } = await toBaseAmount(
      workspace.id,
      parsed.data,
      existing.currency,
      workspace.currency,
      existing.date,
    );

    await db.transaction.update({
      where: { id },
      data: { amount: parsed.data, baseAmount, fxRate },
    });
    await adjustDebt(db, existing.debtId, parsed.data - existing.amount, existing.date);

    revalidateEverything();
    return { ok: true, data: { id } };
  });
}

/**
 * Move a transaction to another day, and nothing else.
 *
 * Its own action rather than a trip through `updateTransaction` so the date
 * shown in a list can be tapped and changed on the spot. The exchange rate is
 * re-read, because the rate that applies is the one in force on the
 * transaction's date — moving a foreign-currency entry across a rate change
 * has to move its base amount with it.
 */
export async function updateTransactionDate(
  id: string,
  date: string,
): Promise<ActionResult<{ id: string }>> {
  return tracked<ActionResult<{ id: string }>>("update", "Transaction", async () => {
    const parsed = z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .safeParse(date);
    if (!parsed.success) return { ok: false, error: "Enter a valid date." };

    const { workspace } = await requireWrite();
    const existing = await db.transaction.findFirst({
      where: { id, workspaceId: workspace.id },
      select: { id: true, amount: true, currency: true },
    });
    if (!existing) return { ok: false, error: "Transaction not found." };

    const { baseAmount, fxRate } = await toBaseAmount(
      workspace.id,
      existing.amount,
      existing.currency,
      workspace.currency,
      parsed.data,
    );

    await db.transaction.update({
      where: { id },
      data: { date: parsed.data, baseAmount, fxRate },
    });

    revalidateEverything();
    return { ok: true, data: { id } };
  });
}

export async function deleteTransaction(id: string): Promise<ActionResult> {
  return tracked<ActionResult>("delete", "Transaction", async () => {
    const { workspace } = await requireWrite();

    const existing = await db.transaction.findFirst({
      where: { id, workspaceId: workspace.id },
      select: { id: true, amount: true, date: true, debtId: true, occurrence: { select: { id: true } } },
    });
    if (!existing) return { ok: false, error: "Transaction not found." };

    // If this transaction came from a plan, deleting it puts the occurrence back
    // on the due list rather than silently erasing that month's obligation.
    await db.$transaction(async (tx) => {
      if (existing.occurrence) {
        await tx.occurrence.update({
          where: { id: existing.occurrence.id },
          data: { status: "due", transactionId: null, paidAt: null },
        });
      }
      // A deleted repayment is money still owed.
      await adjustDebt(tx, existing.debtId, -existing.amount, existing.date);
      await tx.transaction.delete({ where: { id } });
    });

    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

const tagsSchema = z.object({
  accountId: z.string().min(1).optional(),
  areaId: z.string().min(1).nullable().optional(),
  categoryId: z.string().min(1).nullable().optional(),
});

/** Change just the account, area or category, straight from the tag on a row. */
export async function setTransactionTags(id: string, raw: unknown): Promise<ActionResult> {
  return tracked<ActionResult>("update", "Transaction", async () => {
    const parsed = tagsSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Invalid input" };
    const { accountId, ...tags } = parsed.data;

    const { workspace } = await requireWrite();
    const existing = await db.transaction.findFirst({
      where: { id, workspaceId: workspace.id },
      select: { amount: true, date: true, toAccountId: true },
    });
    if (!existing) return { ok: false, error: "Transaction not found." };

    let moved = {};
    if (accountId) {
      if (accountId === existing.toAccountId) return { ok: false, error: "Pick two different accounts." };
      const account = await db.account.findFirst({
        where: { id: accountId, workspaceId: workspace.id },
        select: { currency: true },
      });
      if (!account) return { ok: false, error: "Account not found." };
      // An account brings its currency with it, and the converted figure follows.
      moved = {
        accountId,
        currency: account.currency,
        ...(await toBaseAmount(workspace.id, existing.amount, account.currency, workspace.currency, existing.date)),
      };
    }

    await db.transaction.update({ where: { id }, data: { ...tags, ...moved } });
    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

const categorySchema = z.object({ ids: z.array(z.string().min(1)).min(1).max(1000), categoryId: z.string().min(1) });

/**
 * One category for several entries at once. A plan that never had one takes it
 * too, or its next payment would turn up without a category all over again.
 */
export async function setCategory(ids: string[], categoryId: string): Promise<ActionResult> {
  return tracked<ActionResult>("update", "Transaction", async () => {
    const parsed = categorySchema.safeParse({ ids, categoryId });
    if (!parsed.success) return { ok: false, error: "Invalid input" };

    const { workspace } = await requireWrite();
    const category = await db.category.findFirst({
      where: { id: categoryId, workspaceId: workspace.id },
      select: { kind: true },
    });
    if (!category) return { ok: false, error: "Category not found." };
    const entries = await db.transaction.findMany({
      where: {
        id: { in: ids },
        workspaceId: workspace.id,
        type: category.kind === "both" ? { in: ["expense", "income"] } : category.kind,
      },
      select: { id: true, planId: true },
    });
    if (entries.length === 0) return { ok: false, error: "Transaction not found." };

    const plans = [...new Set(entries.flatMap((entry) => entry.planId ?? []))];
    await db.$transaction([
      db.transaction.updateMany({ where: { id: { in: entries.map((entry) => entry.id) } }, data: { categoryId } }),
      db.plan.updateMany({ where: { id: { in: plans }, workspaceId: workspace.id, categoryId: null }, data: { categoryId } }),
    ]);

    revalidateEverything();
    return { ok: true, data: undefined };
  });
}
