"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { today as todayPlain } from "@/lib/dates";
import { toBaseAmount } from "@/lib/fx";
import { requireWrite } from "@/lib/workspace";
import { payingAccount } from "@/lib/accounts";
import { tracked } from "@/lib/tracked";
import { DEBT_DIRECTIONS } from "@/lib/enums";
import { MAX_MINOR } from "@/lib/money";
import type { ActionResult } from "./transactions";

const plainDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** The end of an order somebody arranged; still unarranged (0) if nobody has. */
const after = ({ _max }: { _max: { sortOrder: number | null } }) => (_max.sortOrder ? _max.sortOrder + 1 : 0);

export async function savePerson(id: string | null, raw: unknown): Promise<ActionResult<{ id: string }>> {
  return tracked<ActionResult<{ id: string }>>(id ? "update" : "create", "Person", async () => {
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(60),
        phone: z.string().trim().max(40).nullable().optional(),
        note: z.string().trim().max(200).nullable().optional(),
      })
      .safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Invalid input" };

    const { workspace } = await requireWrite();
    const data = {
      name: parsed.data.name,
      phone: parsed.data.phone || null,
      note: parsed.data.note || null,
    };

    const person = id
      ? await db.person.update({ where: { id }, data, select: { id: true } })
      : await db.person.create({
          data: {
            ...data,
            workspaceId: workspace.id,
            sortOrder: after(await db.person.aggregate({ where: { workspaceId: workspace.id }, _max: { sortOrder: true } })),
          },
          select: { id: true },
        });

    revalidatePath("/", "layout");
    return { ok: true, data: person };
  });
}

export async function removePerson(id: string): Promise<ActionResult> {
  return tracked<ActionResult>("delete", "Person", async () => {
    const { workspace } = await requireWrite();
    const person = await db.person.findFirst({ where: { id, workspaceId: workspace.id } });
    if (!person) return { ok: false, error: "Not found." };

    await db.person.delete({ where: { id } });
    revalidatePath("/", "layout");
    return { ok: true, data: undefined };
  });
}

const debtSchema = z.object({
  personId: z.string().min(1),
  direction: z.enum(DEBT_DIRECTIONS),
  amount: z.number().int().positive().max(MAX_MINOR),
  /// The day the debt was taken on.
  date: plainDate,
  /// The day it's meant to be paid back by. Null when nothing was agreed.
  dueDate: plainDate.nullable().optional(),
  /// The day it was actually paid back. Normally written by `settleDebt`, but
  /// editable by hand for a debt settled before it was ever recorded here.
  settledDate: plainDate.nullable().optional(),
  note: z.string().trim().max(200).nullable().optional(),
  accountId: z.string().min(1).nullable().optional(),
  areaId: z.string().min(1).nullable().optional(),
});

export async function saveDebt(id: string | null, raw: unknown): Promise<ActionResult> {
  return tracked<ActionResult>(id ? "update" : "create", "DebtEntry", async () => {
    const parsed = debtSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }

    const { workspace } = await requireWrite();
    const input = parsed.data;

    const person = await db.person.findFirst({
      where: { id: input.personId, workspaceId: workspace.id },
      select: { id: true },
    });
    if (!person) return { ok: false, error: "Person not found." };

    const data = {
      personId: input.personId,
      direction: input.direction,
      amount: input.amount,
      date: input.date,
      dueDate: input.dueDate ?? null,
      note: input.note || null,
      currency: workspace.currency,
      accountId: input.accountId || null,
      areaId: input.areaId || null,
    };

    if (id) {
      const existing = await db.debtEntry.findFirst({ where: { id, workspaceId: workspace.id } });
      if (!existing) return { ok: false, error: "Not found." };

      // Editing the amount can move a debt either side of fully-repaid, so the
      // repaid-on date has to follow. Shrinking it below what's already been
      // repaid would otherwise leave a debt owing a negative balance.
      const settledAmount = Math.min(existing.settledAmount, input.amount);
      const fullySettled = settledAmount >= input.amount;

      await db.debtEntry.update({
        where: { id },
        data: {
          ...data,
          settledAmount,
          settledDate: fullySettled
            ? (input.settledDate ?? existing.settledDate ?? input.date)
            : null,
        },
      });
    } else {
      await db.debtEntry.create({
        data: {
          ...data,
          workspaceId: workspace.id,
          // A debt can be entered already settled — recording one from months ago.
          settledAmount: input.settledDate ? input.amount : 0,
          settledDate: input.settledDate ?? null,
          sortOrder: after(
            await db.debtEntry.aggregate({
              where: { personId: input.personId, direction: input.direction },
              _max: { sortOrder: true },
            }),
          ),
        },
      });
    }

    revalidatePath("/", "layout");
    return { ok: true, data: undefined };
  });
}

export async function removeDebt(id: string): Promise<ActionResult> {
  return tracked<ActionResult>("delete", "DebtEntry", async () => {
    const { workspace } = await requireWrite();
    const debt = await db.debtEntry.findFirst({ where: { id, workspaceId: workspace.id } });
    if (!debt) return { ok: false, error: "Not found." };

    await db.debtEntry.delete({ where: { id } });
    revalidatePath("/", "layout");
    return { ok: true, data: undefined };
  });
}

/**
 * Record a repayment against a debt.
 *
 * Repayments accumulate in `settledAmount` rather than reducing `amount`, so
 * the original size of the debt stays visible — "200 of 500 repaid" is more
 * useful than a balance that silently shrinks.
 */
export async function settleDebt(
  id: string,
  rawAmount: number,
  rawDate?: string,
  /** Where the money moved. Given one, the repayment is also recorded there. */
  accountId?: string | null,
): Promise<ActionResult<{ fullySettled: boolean }>> {
  return tracked<ActionResult<{ fullySettled: boolean }>>("pay", "DebtEntry", async () => {
    const parsed = z
      .object({
        amount: z.number().int().positive().max(MAX_MINOR),
        date: plainDate.optional(),
      })
      .safeParse({ amount: rawAmount, date: rawDate });
    if (!parsed.success) return { ok: false, error: "Enter a valid amount." };

    const { workspace } = await requireWrite();
    const debt = await db.debtEntry.findFirst({
      where: { id, workspaceId: workspace.id },
      include: { person: { select: { name: true } } },
    });
    if (!debt) return { ok: false, error: "Not found." };

    const outstanding = debt.amount - debt.settledAmount;
    if (parsed.data.amount > outstanding) {
      return { ok: false, error: "That's more than what's still owed." };
    }

    const settledAmount = debt.settledAmount + parsed.data.amount;
    const fullySettled = settledAmount >= debt.amount;

    const date = parsed.data.date ?? todayPlain();

    const account = accountId ? await payingAccount(workspace.id, accountId) : null;
    if (accountId && !account) return { ok: false, error: "Account not found." };
    if (account && account.currency !== debt.currency) {
      return { ok: false, error: `Pick an account in ${debt.currency}.` };
    }
    const base =
      account &&
      (await toBaseAmount(workspace.id, parsed.data.amount, debt.currency, workspace.currency, date));

    // Together or not at all: a repaid debt with no money moved, or money moved
    // with the debt still open, are both worse than an error.
    await db.$transaction(async (tx) => {
      if (account && base) {
        await tx.transaction.create({
          data: {
            workspaceId: workspace.id,
            // Paying someone back is money out; being paid back is money in.
            type: debt.direction === "lent" ? "income" : "expense",
            amount: parsed.data.amount,
            currency: debt.currency,
            ...base,
            date,
            accountId: account.id,
            areaId: debt.areaId,
            payee: debt.person.name,
            note: debt.note,
            debtId: debt.id,
          },
        });
      }
      await tx.debtEntry.update({
        where: { id },
        data: {
          settledAmount,
          // Only the repayment that closes the debt dates it. A part payment
          // leaves the debt open, and an open debt has no paid-back date.
          settledDate: fullySettled ? date : null,
        },
      });
    });

    revalidatePath("/", "layout");
    return { ok: true, data: { fullySettled } };
  });
}

/**
 * Put a settled debt back to owing — for a repayment logged by mistake, or one
 * that bounced. Clears every repayment rather than unwinding the last one,
 * because the entries don't record individual repayments, only the running
 * total.
 */
export async function reopenDebt(id: string): Promise<ActionResult> {
  return tracked<ActionResult>("update", "DebtEntry", async () => {
    const { workspace } = await requireWrite();
    const debt = await db.debtEntry.findFirst({ where: { id, workspaceId: workspace.id } });
    if (!debt) return { ok: false, error: "Not found." };

    await db.$transaction(async (tx) => {
      // The entries those repayments recorded go with them, as they do when a
      // paid bill is put back to unpaid.
      await tx.transaction.deleteMany({ where: { workspaceId: workspace.id, debtId: id } });
      await tx.debtEntry.update({
        where: { id },
        data: { settledAmount: 0, settledDate: null },
      });
    });

    revalidatePath("/", "layout");
    return { ok: true, data: undefined };
  });
}

const patchSchema = z.object({
  accountId: z.string().min(1).nullable().optional(),
  areaId: z.string().min(1).nullable().optional(),
  dueDate: plainDate.optional(),
});

/** Change one thing about a debt, straight from the row it's shown on. */
export async function patchDebt(id: string, raw: unknown): Promise<ActionResult> {
  return tracked<ActionResult>("update", "DebtEntry", async () => {
    const parsed = patchSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Invalid input" };

    const { workspace } = await requireWrite();
    const debt = await db.debtEntry.findFirst({ where: { id, workspaceId: workspace.id } });
    if (!debt) return { ok: false, error: "Not found." };

    await db.debtEntry.update({ where: { id }, data: parsed.data });
    revalidatePath("/", "layout");
    return { ok: true, data: undefined };
  });
}
