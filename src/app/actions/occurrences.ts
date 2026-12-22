"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { toBaseAmount } from "@/lib/fx";
import { MAX_MINOR } from "@/lib/money";
import { requireWrite } from "@/lib/workspace";
import { payingAccount } from "@/lib/accounts";
import { tracked } from "@/lib/tracked";
import type { ActionResult } from "./transactions";

const confirmSchema = z.object({
  occurrenceId: z.string().min(1),
  /** The real amount paid, which for a variable bill differs from the estimate. */
  amount: z.number().int().positive().max(MAX_MINOR),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  accountId: z.string().min(1).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
});

function revalidateEverything() {
  revalidatePath("/", "layout");
}

/**
 * Marks an occurrence paid and records the transaction it produced.
 *
 * The two writes are wrapped in one database transaction: an occurrence marked
 * paid without its transaction would silently lose money from the ledger, and a
 * transaction without the occurrence marked would keep nagging you to pay a
 * bill you already paid.
 */
export async function confirmOccurrence(raw: unknown): Promise<ActionResult<{ transactionId: string }>> {
  return tracked<ActionResult<{ transactionId: string }>>("pay", "Transaction", async () => {
    const parsed = confirmSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }
    const input = parsed.data;
    const { workspace } = await requireWrite();

    const occurrence = await db.occurrence.findFirst({
      where: { id: input.occurrenceId, workspaceId: workspace.id },
      include: { plan: true },
    });
    if (!occurrence) return { ok: false, error: "Not found." };
    if (occurrence.status === "paid") return { ok: false, error: "Already paid." };

    // A bill on a card is paid from the bank account behind it, not the card.
    const account = await payingAccount(
      workspace.id,
      input.accountId ?? occurrence.overrideAccountId ?? occurrence.plan.accountId,
    );
    if (!account) return { ok: false, error: "Account not found." };

    const { baseAmount, fxRate } = await toBaseAmount(
      workspace.id,
      input.amount,
      account.currency,
      workspace.currency,
      input.date,
    );

    const result = await db.$transaction(async (tx) => {
      const transaction = await tx.transaction.create({
        data: {
          workspaceId: workspace.id,
          type: occurrence.plan.txType,
          amount: input.amount,
          currency: account.currency,
          baseAmount,
          fxRate,
          date: input.date,
          accountId: account.id,
          areaId: occurrence.overrideAreaId ?? occurrence.plan.areaId,
          categoryId: occurrence.overrideCategoryId ?? occurrence.plan.categoryId,
          payee: occurrence.overridePayee ?? occurrence.plan.payee,
          note: input.note ?? occurrence.overrideNote ?? occurrence.plan.note,
          planId: occurrence.planId,
        },
        select: { id: true },
      });

      await tx.occurrence.update({
        where: { id: occurrence.id },
        data: {
          status: "paid",
          transactionId: transaction.id,
          paidAt: new Date(),
          // Record what was actually paid, so next month's estimate can learn
          // from it and the plan total stays truthful.
          plannedAmount: input.amount,
        },
      });

      return transaction;
    });

    await completePlanIfFinished(occurrence.planId);

    revalidateEverything();
    return { ok: true, data: { transactionId: result.id } };
  });
}

/** Skip one occurrence — the month you didn't travel, the bill that didn't come. */
export async function skipOccurrence(occurrenceId: string): Promise<ActionResult> {
  return tracked<ActionResult>("update", "Occurrence", async () => {
    const { workspace } = await requireWrite();

    const occurrence = await db.occurrence.findFirst({
      where: { id: occurrenceId, workspaceId: workspace.id },
      select: { id: true, status: true, planId: true },
    });
    if (!occurrence) return { ok: false, error: "Not found." };
    if (occurrence.status === "paid") return { ok: false, error: "Already paid — undo the payment first." };

    await db.occurrence.update({ where: { id: occurrenceId }, data: { status: "skipped" } });
    await completePlanIfFinished(occurrence.planId);

    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

export async function unskipOccurrence(occurrenceId: string): Promise<ActionResult> {
  return tracked<ActionResult>("update", "Occurrence", async () => {
    const { workspace } = await requireWrite();
    const occurrence = await db.occurrence.findFirst({
      where: { id: occurrenceId, workspaceId: workspace.id, status: "skipped" },
      select: { id: true, planId: true },
    });
    if (!occurrence) return { ok: false, error: "Not found." };

    await db.occurrence.update({ where: { id: occurrenceId }, data: { status: "due" } });
    await db.plan.update({ where: { id: occurrence.planId }, data: { status: "active" } });

    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

/** Undo a payment: delete the transaction it created and put it back on the due list. */
export async function unpayOccurrence(occurrenceId: string): Promise<ActionResult> {
  return tracked<ActionResult>("update", "Occurrence", async () => {
    const { workspace } = await requireWrite();

    const occurrence = await db.occurrence.findFirst({
      where: { id: occurrenceId, workspaceId: workspace.id },
      select: { id: true, transactionId: true, planId: true },
    });
    if (!occurrence) return { ok: false, error: "Not found." };

    await db.$transaction(async (tx) => {
      await tx.occurrence.update({
        where: { id: occurrenceId },
        data: { status: "due", transactionId: null, paidAt: null },
      });
      if (occurrence.transactionId) {
        await tx.transaction.delete({ where: { id: occurrence.transactionId } });
      }
    });

    await db.plan.update({ where: { id: occurrence.planId }, data: { status: "active" } });

    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

/**
 * An installment plan with nothing left outstanding is finished. Marking it so
 * keeps it off the active list without the user having to tidy up.
 */
async function completePlanIfFinished(planId: string) {
  const plan = await db.plan.findUnique({
    where: { id: planId },
    select: { id: true, kind: true, status: true },
  });
  if (!plan || plan.kind !== "installment" || plan.status !== "active") return;

  const outstanding = await db.occurrence.count({ where: { planId, status: "due" } });
  if (outstanding === 0) {
    await db.plan.update({ where: { id: planId }, data: { status: "completed" } });
  }
}
