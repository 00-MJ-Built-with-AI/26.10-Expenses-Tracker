"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { toBaseAmount } from "@/lib/fx";
import { isValidAmount, MAX_MINOR } from "@/lib/money";
import { requireWrite } from "@/lib/workspace";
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
}

export async function updateTransaction(id: string, raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = transactionSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }
  const input = parsed.data;

  const { workspace } = await requireWrite();
  const existing = await db.transaction.findFirst({
    where: { id, workspaceId: workspace.id },
    select: { id: true },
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

  revalidateEverything();
  return { ok: true, data: { id } };
}

/**
 * Just the amount — for editing straight in the list without opening the full
 * editor. Everything else about the transaction is left exactly as it was.
 */
export async function updateTransactionAmount(
  id: string,
  amount: number,
): Promise<ActionResult<{ id: string }>> {
  const parsed = z.number().int().positive().max(MAX_MINOR).safeParse(amount);
  if (!parsed.success) return { ok: false, error: "Enter a valid amount." };

  const { workspace } = await requireWrite();
  const existing = await db.transaction.findFirst({
    where: { id, workspaceId: workspace.id },
    select: { id: true, currency: true, date: true },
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

  revalidateEverything();
  return { ok: true, data: { id } };
}

export async function deleteTransaction(id: string): Promise<ActionResult> {
  const { workspace } = await requireWrite();

  const existing = await db.transaction.findFirst({
    where: { id, workspaceId: workspace.id },
    select: { id: true, occurrence: { select: { id: true } } },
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
    await tx.transaction.delete({ where: { id } });
  });

  revalidateEverything();
  return { ok: true, data: undefined };
}
