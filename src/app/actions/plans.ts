"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { requireWrite } from "@/lib/workspace";
import { tracked } from "@/lib/tracked";
import { toBaseAmount } from "@/lib/fx";
import { MAX_MINOR } from "@/lib/money";
import { computeEarlyPayoff, computeInstallment } from "@/lib/installments";
import { serializeDayList } from "@/lib/recurrence";
import { EDIT_SCOPES, FREQUENCIES, END_OF_MONTH_POLICIES, AMOUNT_MODES } from "@/lib/enums";
import {
  applyPlanDelete,
  applyPlanEdit,
  materializeInstallment,
  materializePlan,
  rescheduleUnpaid,
} from "@/lib/plans/service";
import { today } from "@/lib/dates";
import type { ActionResult } from "./transactions";

const plainDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "invalid date");

const basePlan = {
  title: z.string().trim().min(1).max(120),
  titleAr: z.string().trim().max(120).nullable().optional(),
  txType: z.enum(["expense", "income"]).default("expense"),
  accountId: z.string().min(1),
  areaId: z.string().min(1).nullable().optional(),
  categoryId: z.string().min(1).nullable().optional(),
  payee: z.string().trim().max(120).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  startDate: plainDate,
};

const recurringSchema = z.object({
  ...basePlan,
  kind: z.literal("recurring"),
  amount: z.number().int().positive().max(MAX_MINOR),
  amountMode: z.enum(AMOUNT_MODES).default("fixed"),
  freq: z.enum(FREQUENCIES).default("monthly"),
  interval: z.number().int().min(1).max(60).default(1),
  byMonthDays: z.array(z.number().int().min(1).max(31)).nullable().optional(),
  byWeekdays: z.array(z.number().int().min(0).max(6)).nullable().optional(),
  endOfMonthPolicy: z.enum(END_OF_MONTH_POLICIES).default("clamp"),
  endDate: plainDate.nullable().optional(),
  count: z.number().int().min(1).max(600).nullable().optional(),
  /**
   * Groups this plan under Subscriptions. It is still an ordinary recurring
   * bill in every other respect — see the note on the column in the schema.
   */
  isSubscription: z.boolean().default(false),
});

const installmentSchema = z.object({
  ...basePlan,
  kind: z.literal("installment"),
  /** Either the total or the monthly figure — whichever the user typed. */
  totalAmount: z.number().int().min(0).max(MAX_MINOR).nullable().optional(),
  monthlyAmount: z.number().int().min(0).max(MAX_MINOR).nullable().optional(),
  months: z.number().int().min(1).max(360),
  downPayment: z.number().int().min(0).max(MAX_MINOR).nullable().optional(),
  feeAmount: z.number().int().min(0).max(MAX_MINOR).nullable().optional(),
});

const createSchema = z.discriminatedUnion("kind", [recurringSchema, installmentSchema]);

function revalidateEverything() {
  revalidatePath("/", "layout");
}

export async function createPlan(raw: unknown): Promise<ActionResult<{ id: string }>> {
  return tracked<ActionResult<{ id: string }>>("create", "Plan", async () => {
    const parsed = createSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }
    const input = parsed.data;
    const { workspace } = await requireWrite();

    const account = await db.account.findFirst({
      where: { id: input.accountId, workspaceId: workspace.id },
      select: { currency: true },
    });
    if (!account) return { ok: false, error: "Account not found." };

    if (input.kind === "installment") {
      const computed = computeInstallment({
        totalAmount: input.totalAmount,
        monthlyAmount: input.monthlyAmount,
        months: input.months,
        downPayment: input.downPayment,
        feeAmount: input.feeAmount,
      });
      if (computed.financedAmount <= 0) {
        return { ok: false, error: "Enter a total or a monthly amount." };
      }

      const plan = await db.plan.create({
        data: {
          workspaceId: workspace.id,
          kind: "installment",
          txType: input.txType,
          title: input.title,
          titleAr: input.titleAr || null,
          accountId: input.accountId,
          areaId: input.areaId || null,
          categoryId: input.categoryId || null,
          payee: input.payee || null,
          note: input.note || null,
          currency: account.currency,
          amount: computed.monthlyAmount,
          amountMode: "fixed",
          freq: "monthly",
          interval: 1,
          endOfMonthPolicy: "clamp",
          startDate: input.startDate,
          count: computed.months,
          totalAmount: computed.totalAmount,
          downPayment: computed.downPayment || null,
          feeAmount: computed.feeAmount || null,
          status: "active",
          seriesId: crypto.randomUUID(),
        },
        select: { id: true },
      });

      await materializeInstallment(plan.id);
      revalidateEverything();
      return { ok: true, data: plan };
    }

    const plan = await db.plan.create({
      data: {
        workspaceId: workspace.id,
        kind: "recurring",
        txType: input.txType,
        title: input.title,
        titleAr: input.titleAr || null,
        accountId: input.accountId,
        areaId: input.areaId || null,
        categoryId: input.categoryId || null,
        payee: input.payee || null,
        note: input.note || null,
        currency: account.currency,
        amount: input.amount,
        amountMode: input.amountMode,
        isSubscription: input.isSubscription,
        freq: input.freq,
        interval: input.interval,
        byMonthDays: serializeDayList(input.byMonthDays ?? null),
        byWeekdays: serializeDayList(input.byWeekdays ?? null),
        endOfMonthPolicy: input.endOfMonthPolicy,
        startDate: input.startDate,
        endDate: input.endDate || null,
        count: input.count ?? null,
        status: "active",
        seriesId: crypto.randomUUID(),
      },
      select: { id: true },
    });

    await materializePlan(plan.id, workspace.horizonMonths);
    revalidateEverything();
    return { ok: true, data: plan };
  });
}

const scopedEditSchema = z.object({
  occurrenceId: z.string().min(1),
  scope: z.enum(EDIT_SCOPES),
  fields: z.object({
    title: z.string().trim().min(1).max(120).optional(),
    amount: z.number().int().positive().max(MAX_MINOR).optional(),
    // Honoured only for the `this` scope; applyPlanEdit strips it otherwise.
    dueDate: plainDate.optional(),
    amountMode: z.enum(AMOUNT_MODES).optional(),
    accountId: z.string().min(1).optional(),
    areaId: z.string().min(1).nullable().optional(),
    categoryId: z.string().min(1).nullable().optional(),
    payee: z.string().trim().max(120).nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
  }),
});

/**
 * The Google-Calendar-style edit. The scope decides whether this writes an
 * exception, rewrites history, or splits the series — see lib/plans/service.ts.
 */
export async function editPlanOccurrence(raw: unknown): Promise<ActionResult<{ planId: string }>> {
  return tracked<ActionResult<{ planId: string }>>("update", "Occurrence", async () => {
    const parsed = scopedEditSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }
    const { occurrenceId, scope, fields } = parsed.data;

    const { workspace } = await requireWrite();
    const occurrence = await db.occurrence.findFirst({
      where: { id: occurrenceId, workspaceId: workspace.id },
      select: { id: true },
    });
    if (!occurrence) return { ok: false, error: "Not found." };

    const result = await applyPlanEdit({ occurrenceId, scope, fields });
    revalidateEverything();
    return { ok: true, data: result };
  });
}

export async function deletePlanOccurrence(raw: unknown): Promise<ActionResult> {
  return tracked<ActionResult>("delete", "Occurrence", async () => {
    const parsed = z
      .object({ occurrenceId: z.string().min(1), scope: z.enum(EDIT_SCOPES) })
      .safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Invalid input" };

    const { workspace } = await requireWrite();
    const occurrence = await db.occurrence.findFirst({
      where: { id: parsed.data.occurrenceId, workspaceId: workspace.id },
      select: { id: true },
    });
    if (!occurrence) return { ok: false, error: "Not found." };

    await applyPlanDelete(parsed.data);
    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

// Same shapes the create form submits, minus `kind` — a plan's kind is fixed,
// since turning an installment into a recurring bill is a different object.
const updateRecurringSchema = recurringSchema.omit({ kind: true });
const updateInstallmentSchema = installmentSchema.omit({ kind: true });

/**
 * Edit the plan itself — every field, schedule included.
 *
 * The plan row is written first, then `rescheduleUnpaid` rebuilds the entries
 * that haven't been paid. Recorded payments and their transactions survive
 * untouched, so correcting "15 months" to "18" halfway through adds the missing
 * months rather than rewriting what already happened.
 */
export async function updatePlanFull(planId: string, raw: unknown): Promise<ActionResult> {
  return tracked<ActionResult>("update", "Plan", async () => {
    const { workspace } = await requireWrite();

    const plan = await db.plan.findFirst({
      where: { id: planId, workspaceId: workspace.id },
      select: { id: true, kind: true },
    });
    if (!plan) return { ok: false, error: "Not found." };

    const parsed =
      plan.kind === "installment"
        ? updateInstallmentSchema.safeParse(raw)
        : updateRecurringSchema.safeParse(raw);

    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }

    const account = await db.account.findFirst({
      where: { id: parsed.data.accountId, workspaceId: workspace.id },
      select: { currency: true },
    });
    if (!account) return { ok: false, error: "Account not found." };

    const shared = {
      title: parsed.data.title,
      titleAr: parsed.data.titleAr || null,
      txType: parsed.data.txType,
      accountId: parsed.data.accountId,
      areaId: parsed.data.areaId || null,
      categoryId: parsed.data.categoryId || null,
      payee: parsed.data.payee || null,
      note: parsed.data.note || null,
      currency: account.currency,
      startDate: parsed.data.startDate,
    };

    if (plan.kind === "installment") {
      const input = parsed.data as z.infer<typeof updateInstallmentSchema>;
      const computed = computeInstallment({
        totalAmount: input.totalAmount,
        monthlyAmount: input.monthlyAmount,
        months: input.months,
        downPayment: input.downPayment,
        feeAmount: input.feeAmount,
      });
      if (computed.financedAmount <= 0) {
        return { ok: false, error: "Enter a total or a monthly amount." };
      }

      await db.plan.update({
        where: { id: planId },
        data: {
          ...shared,
          amount: computed.monthlyAmount,
          count: computed.months,
          totalAmount: computed.totalAmount,
          downPayment: computed.downPayment || null,
          feeAmount: computed.feeAmount || null,
        },
      });
    } else {
      const input = parsed.data as z.infer<typeof updateRecurringSchema>;

      await db.plan.update({
        where: { id: planId },
        data: {
          ...shared,
          amount: input.amount,
          amountMode: input.amountMode,
          isSubscription: input.isSubscription,
          freq: input.freq,
          interval: input.interval,
          byMonthDays: serializeDayList(input.byMonthDays ?? null),
          byWeekdays: serializeDayList(input.byWeekdays ?? null),
          endOfMonthPolicy: input.endOfMonthPolicy,
          endDate: input.endDate || null,
          count: input.count ?? null,
        },
      });
    }

    await rescheduleUnpaid(planId, workspace.horizonMonths);

    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

export async function setPlanStatus(planId: string, status: "active" | "paused"): Promise<ActionResult> {
  return tracked<ActionResult>("update", "Plan", async () => {
    const { workspace } = await requireWrite();
    const plan = await db.plan.findFirst({
      where: { id: planId, workspaceId: workspace.id },
      select: { id: true },
    });
    if (!plan) return { ok: false, error: "Not found." };

    await db.plan.update({ where: { id: planId }, data: { status } });
    if (status === "active") await materializePlan(planId, workspace.horizonMonths);

    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

export async function deletePlan(planId: string): Promise<ActionResult> {
  return tracked<ActionResult>("delete", "Plan", async () => {
    const { workspace } = await requireWrite();
    const plan = await db.plan.findFirst({
      where: { id: planId, workspaceId: workspace.id },
      select: { id: true },
    });
    if (!plan) return { ok: false, error: "Not found." };

    // Unpaid occurrences go with the plan; recorded payments stay, because they
    // are real money that really moved.
    await db.$transaction(async (tx) => {
      await tx.occurrence.deleteMany({ where: { planId, status: { not: "paid" } } });
      await tx.plan.delete({ where: { id: planId } });
    });

    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

/**
 * Settle everything still outstanding on an installment plan with one payment.
 */
export async function payOffPlanEarly(
  planId: string,
  date: string = today(),
): Promise<ActionResult<{ amount: number }>> {
  return tracked<ActionResult<{ amount: number }>>("pay", "Transaction", async () => {
    const { workspace } = await requireWrite();

    const plan = await db.plan.findFirst({
      where: { id: planId, workspaceId: workspace.id },
      include: { occurrences: { select: { id: true, status: true, plannedAmount: true } } },
    });
    if (!plan) return { ok: false, error: "Not found." };

    const { settlementAmount, occurrenceIds } = computeEarlyPayoff(plan.occurrences);
    if (occurrenceIds.length === 0) return { ok: false, error: "Nothing left to pay." };

    const account = await db.account.findFirst({
      where: { id: plan.accountId, workspaceId: workspace.id },
      select: { currency: true },
    });
    if (!account) return { ok: false, error: "Account not found." };

    const { baseAmount, fxRate } = await toBaseAmount(
      workspace.id,
      settlementAmount,
      account.currency,
      workspace.currency,
      date,
    );

    await db.$transaction(async (tx) => {
      const transaction = await tx.transaction.create({
        data: {
          workspaceId: workspace.id,
          type: plan.txType,
          amount: settlementAmount,
          currency: account.currency,
          baseAmount,
          fxRate,
          date,
          accountId: plan.accountId,
          areaId: plan.areaId,
          categoryId: plan.categoryId,
          payee: plan.payee,
          note: plan.note,
          planId: plan.id,
        },
        select: { id: true },
      });

      // The settlement is one transaction, so it is attached to the first
      // remaining occurrence; the rest are closed without their own transaction.
      await tx.occurrence.update({
        where: { id: occurrenceIds[0] },
        data: {
          status: "paid",
          transactionId: transaction.id,
          paidAt: new Date(),
          plannedAmount: settlementAmount,
        },
      });

      if (occurrenceIds.length > 1) {
        await tx.occurrence.updateMany({
          where: { id: { in: occurrenceIds.slice(1) } },
          data: { status: "paid", paidAt: new Date(), plannedAmount: 0 },
        });
      }

      await tx.plan.update({ where: { id: plan.id }, data: { status: "completed" } });
    });

    revalidateEverything();
    return { ok: true, data: { amount: settlementAmount } };
  });
}

const planTagsSchema = z.object({
  accountId: z.string().min(1).optional(),
  areaId: z.string().min(1).nullable().optional(),
  categoryId: z.string().min(1).nullable().optional(),
});

/**
 * Change what a whole plan is tagged with, from the tag on a row.
 *
 * Everything still to be paid follows, because unpaid entries read these off
 * the plan. Payments already recorded keep the account they really came from.
 */
export async function setPlanTags(planId: string, raw: unknown): Promise<ActionResult> {
  return tracked<ActionResult>("update", "Plan", async () => {
    const parsed = planTagsSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Invalid input" };

    const { workspace } = await requireWrite();
    const plan = await db.plan.findFirst({
      where: { id: planId, workspaceId: workspace.id },
      select: { id: true },
    });
    if (!plan) return { ok: false, error: "Not found." };

    let currency = {};
    if (parsed.data.accountId) {
      const account = await db.account.findFirst({
        where: { id: parsed.data.accountId, workspaceId: workspace.id },
        select: { currency: true },
      });
      if (!account) return { ok: false, error: "Account not found." };
      currency = { currency: account.currency };
    }

    await db.plan.update({ where: { id: planId }, data: { ...parsed.data, ...currency } });
    revalidateEverything();
    return { ok: true, data: undefined };
  });
}
