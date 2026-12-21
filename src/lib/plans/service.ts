/**
 * Plan lifecycle: turning a rule into rows in the database, and applying an
 * edit at the scope the user chose.
 *
 * Occurrences are MATERIALISED (real rows) rather than computed on the fly,
 * because each one can be edited, skipped or paid individually — state that has
 * to live somewhere. Open-ended plans keep a rolling horizon of rows ahead of
 * today; finite ones (installments) get their whole schedule up front.
 *
 * The identity of an occurrence is its `seq`, its index in the rule's output.
 * That's what lets an occurrence whose date was moved by hand still be
 * recognised as "the third one" when the series is regenerated.
 */

import { db } from "../db";
import { toBaseAmount } from "../fx";
import { addDays, addMonths, today, type PlainDate } from "../dates";
import { generateOccurrences, parseDayList, type RecurrenceRule } from "../recurrence";
import { buildSchedule, computeInstallment } from "../installments";
import type { EditScope } from "../enums";

type PlanRecord = {
  id: string;
  workspaceId: string;
  kind: string;
  amount: number;
  freq: string;
  interval: number;
  byMonthDays: string | null;
  byWeekdays: string | null;
  endOfMonthPolicy: string;
  startDate: string;
  endDate: string | null;
  count: number | null;
  status: string;
};

/**
 * Sentinel for "no ceiling". Only ever passed for plans that stop themselves,
 * so it bounds nothing that isn't already bounded.
 */
const FAR_FUTURE = "2100-01-01";

/** A plan with an end date or a payment count knows where it stops. */
function planIsFinite(plan: { endDate: string | null; count: number | null }): boolean {
  return !!plan.endDate || (plan.count ?? 0) > 0;
}

export function ruleFromPlan(plan: PlanRecord): RecurrenceRule {
  return {
    freq: plan.freq as RecurrenceRule["freq"],
    interval: plan.interval,
    byMonthDays: parseDayList(plan.byMonthDays),
    byWeekdays: parseDayList(plan.byWeekdays),
    endOfMonthPolicy: plan.endOfMonthPolicy as RecurrenceRule["endOfMonthPolicy"],
    startDate: plan.startDate,
    endDate: plan.endDate,
    count: plan.count,
  };
}

/**
 * Create any occurrence rows the rule calls for that don't exist yet, out to
 * `horizonMonths` past today. Safe to call repeatedly — it only fills gaps, and
 * never touches an occurrence that already exists (paid, skipped or edited).
 */
export async function materializePlan(planId: string, horizonMonths = 24): Promise<number> {
  const plan = await db.plan.findUnique({ where: { id: planId } });
  if (!plan || plan.status === "cancelled" || plan.status === "completed") return 0;

  const existing = await db.occurrence.findMany({
    where: { planId },
    select: { seq: true },
  });
  const existingSeqs = new Set(existing.map((o) => o.seq));

  // A finite plan generates its whole schedule, however far out it runs — the
  // rule stops itself at `endDate`/`count`, so this stays bounded. Only
  // open-ended plans need the rolling horizon to keep the table from growing
  // without limit.
  const until = planIsFinite(plan) ? FAR_FUTURE : addMonths(today(), horizonMonths);
  const dates = generateOccurrences(ruleFromPlan(plan), { until });

  const missing = dates
    .map((dueDate, index) => ({ dueDate, seq: index + 1 }))
    .filter(({ seq }) => !existingSeqs.has(seq));

  if (missing.length === 0) return 0;

  await db.occurrence.createMany({
    data: missing.map(({ dueDate, seq }) => ({
      workspaceId: plan.workspaceId,
      planId: plan.id,
      seq,
      dueDate,
      plannedAmount: plan.amount,
    })),
  });

  return missing.length;
}

/**
 * Build the full schedule for an installment plan in one go, including the
 * down payment as occurrence 1 when there is one.
 */
export async function materializeInstallment(planId: string): Promise<number> {
  const plan = await db.plan.findUnique({ where: { id: planId } });
  if (!plan) return 0;

  const existing = await db.occurrence.count({ where: { planId } });
  if (existing > 0) return 0;

  const computed = computeInstallment({
    totalAmount: plan.totalAmount,
    monthlyAmount: plan.amount,
    months: plan.count ?? 1,
    downPayment: plan.downPayment,
    feeAmount: plan.feeAmount,
  });

  const schedule = buildSchedule(computed, plan.startDate);

  await db.occurrence.createMany({
    data: schedule.map((entry) => ({
      workspaceId: plan.workspaceId,
      planId: plan.id,
      seq: entry.seq,
      dueDate: entry.dueDate,
      plannedAmount: entry.amount,
    })),
  });

  return schedule.length;
}

/**
 * Rebuild a plan's unpaid entries after its schedule changed.
 *
 * Recorded payments are facts: a paid or skipped occurrence keeps its date, its
 * amount, its `seq` and its transaction, untouched. Only `due` entries are
 * discarded and regenerated from the new rule — so correcting "15 months" to
 * "18 months" halfway through a plan adds the missing months instead of
 * rewriting history.
 *
 * New entries are numbered from above the highest retained `seq`, which both
 * respects the `@@unique([planId, seq])` constraint and keeps the "Month N of M"
 * labels moving forwards. When nothing has been paid yet — the common case of
 * fixing a plan you just created — numbering restarts cleanly at 1.
 */
export async function rescheduleUnpaid(planId: string, horizonMonths = 24): Promise<number> {
  const plan = await db.plan.findUnique({
    where: { id: planId },
    include: { occurrences: { select: { id: true, seq: true, dueDate: true, status: true } } },
  });
  if (!plan) return 0;

  const retained = plan.occurrences.filter((o) => o.status !== "due");
  const retainedDates = new Set(retained.map((o) => o.dueDate));
  const nextSeq = retained.reduce((max, o) => Math.max(max, o.seq), 0) + 1;

  await db.occurrence.deleteMany({ where: { planId, status: "due" } });

  const generated: Array<{ dueDate: string; amount: number }> =
    plan.kind === "installment"
      ? buildSchedule(
          computeInstallment({
            totalAmount: plan.totalAmount,
            monthlyAmount: plan.amount,
            months: plan.count ?? 1,
            downPayment: plan.downPayment,
            feeAmount: plan.feeAmount,
          }),
          plan.startDate,
        ).map((entry) => ({ dueDate: entry.dueDate, amount: entry.amount }))
      : generateOccurrences(ruleFromPlan(plan), {
          until: planIsFinite(plan) ? FAR_FUTURE : addMonths(today(), horizonMonths),
        }).map((dueDate) => ({ dueDate, amount: plan.amount }));

  // A date a retained payment already covers must not be duplicated.
  const fresh = generated.filter((entry) => !retainedDates.has(entry.dueDate));
  if (fresh.length === 0) return 0;

  await db.occurrence.createMany({
    data: fresh.map((entry, index) => ({
      workspaceId: plan.workspaceId,
      planId: plan.id,
      seq: nextSeq + index,
      dueDate: entry.dueDate,
      plannedAmount: entry.amount,
    })),
  });

  return fresh.length;
}

/** Top up every active open-ended plan in a workspace. Cheap when there's nothing to do. */
export async function ensureHorizon(workspaceId: string, horizonMonths = 24): Promise<void> {
  const plans = await db.plan.findMany({
    where: { workspaceId, status: "active", kind: "recurring" },
    select: { id: true },
  });

  for (const plan of plans) {
    await materializePlan(plan.id, horizonMonths);
  }
}

// ─────────────────────────────────────────────────────────────
// Edit scopes
// ─────────────────────────────────────────────────────────────

export type PlanEditableFields = {
  title?: string;
  titleAr?: string | null;
  amount?: number;
  amountMode?: string;
  accountId?: string;
  areaId?: string | null;
  categoryId?: string | null;
  payee?: string | null;
  note?: string | null;
  /**
   * Moves a single entry to another day. Only ever honoured for the `this`
   * scope — stamping one calendar date across a whole series is meaningless,
   * so the other scopes strip it.
   */
  dueDate?: PlainDate;
};

/**
 * Apply an edit at the chosen scope.
 *
 * Returns the id of the plan that now owns the edited occurrence — for
 * `this_and_future` that's a NEW plan, because the series was split.
 */
export async function applyPlanEdit({
  occurrenceId,
  scope,
  fields,
}: {
  occurrenceId: string;
  scope: EditScope;
  fields: PlanEditableFields;
}): Promise<{ planId: string }> {
  const occurrence = await db.occurrence.findUniqueOrThrow({
    where: { id: occurrenceId },
    include: { plan: true },
  });
  const plan = occurrence.plan;
  const pivot = occurrence.dueDate;

  // A date belongs to one entry. Anything wider than "this" drops it rather
  // than collapsing a series onto a single day.
  const { dueDate: _movedDate, ...seriesFields } = fields;
  void _movedDate;

  switch (scope) {
    case "this":
      await editSingleOccurrence(occurrenceId, fields);
      return { planId: plan.id };

    case "all":
      await editPlanAndOccurrences(plan.id, seriesFields, {});
      return { planId: plan.id };

    case "all_past":
      // History only: the plan's own defaults are left alone so anything still
      // to come keeps the values it already had.
      await editPlanAndOccurrences(plan.id, seriesFields, { dueDate: { lte: pivot } }, false);
      return { planId: plan.id };

    case "this_and_future":
      return { planId: await splitSeries(plan, pivot, seriesFields) };
  }
}

async function editSingleOccurrence(occurrenceId: string, fields: PlanEditableFields) {
  await db.occurrence.update({
    where: { id: occurrenceId },
    data: {
      // Marking it an exception is what stops a later series-wide edit from
      // overwriting this deliberate one-off change.
      isException: true,
      // `dueDate` IS the effective date — there's no separate override column,
      // and `isException` is what protects the new value.
      ...(fields.dueDate !== undefined ? { dueDate: fields.dueDate } : {}),
      ...(fields.amount !== undefined
        ? { overrideAmount: fields.amount, plannedAmount: fields.amount }
        : {}),
      ...(fields.accountId !== undefined ? { overrideAccountId: fields.accountId } : {}),
      ...(fields.areaId !== undefined ? { overrideAreaId: fields.areaId } : {}),
      ...(fields.categoryId !== undefined ? { overrideCategoryId: fields.categoryId } : {}),
      ...(fields.payee !== undefined ? { overridePayee: fields.payee } : {}),
      ...(fields.note !== undefined ? { overrideNote: fields.note } : {}),
    },
  });

  await syncPaidTransaction(occurrenceId, fields);
}

/**
 * Rewrite a range of occurrences, and optionally the plan's own defaults.
 *
 * Occurrences already marked as exceptions are skipped — a deliberate one-off
 * change should survive a later blanket edit. Paid occurrences have their
 * recorded transaction updated too, which is the whole point of the "all" and
 * "all past" scopes.
 */
async function editPlanAndOccurrences(
  planId: string,
  fields: PlanEditableFields,
  where: { dueDate?: { lte?: PlainDate; gte?: PlainDate } },
  updatePlanDefaults = true,
) {
  if (updatePlanDefaults) {
    await db.plan.update({
      where: { id: planId },
      data: {
        ...(fields.title !== undefined ? { title: fields.title } : {}),
        ...(fields.titleAr !== undefined ? { titleAr: fields.titleAr } : {}),
        ...(fields.amount !== undefined ? { amount: fields.amount } : {}),
        ...(fields.amountMode !== undefined ? { amountMode: fields.amountMode } : {}),
        ...(fields.accountId !== undefined ? { accountId: fields.accountId } : {}),
        ...(fields.areaId !== undefined ? { areaId: fields.areaId } : {}),
        ...(fields.categoryId !== undefined ? { categoryId: fields.categoryId } : {}),
        ...(fields.payee !== undefined ? { payee: fields.payee } : {}),
        ...(fields.note !== undefined ? { note: fields.note } : {}),
      },
    });
  }

  const targets = await db.occurrence.findMany({
    where: { planId, isException: false, ...where },
    select: { id: true, status: true },
  });

  if (fields.amount !== undefined) {
    await db.occurrence.updateMany({
      where: { id: { in: targets.map((t) => t.id) } },
      data: { plannedAmount: fields.amount },
    });
  }

  for (const target of targets) {
    if (target.status === "paid") await syncPaidTransaction(target.id, fields);
  }
}

/**
 * "This and all future": end the existing series the day before the pivot and
 * start a fresh plan from the pivot with the new values, carrying every
 * occurrence from the pivot onwards across to it.
 *
 * The two plans keep the same `seriesId`, so history can still be followed
 * across the split.
 */
async function splitSeries(
  plan: PlanRecord & Record<string, unknown>,
  pivot: PlainDate,
  fields: PlanEditableFields,
): Promise<string> {
  const dayBefore = addDays(pivot, -1);

  return db.$transaction(async (tx) => {
    const movedCount = await tx.occurrence.count({
      where: { planId: plan.id, dueDate: { gte: pivot } },
    });

    const newPlan = await tx.plan.create({
      data: {
        workspaceId: plan.workspaceId,
        kind: plan.kind,
        txType: (plan.txType as string) ?? "expense",
        title: fields.title ?? (plan.title as string),
        titleAr: fields.titleAr !== undefined ? fields.titleAr : ((plan.titleAr as string | null) ?? null),
        accountId: fields.accountId ?? (plan.accountId as string),
        areaId: fields.areaId !== undefined ? fields.areaId : ((plan.areaId as string | null) ?? null),
        categoryId:
          fields.categoryId !== undefined ? fields.categoryId : ((plan.categoryId as string | null) ?? null),
        payee: fields.payee !== undefined ? fields.payee : ((plan.payee as string | null) ?? null),
        note: fields.note !== undefined ? fields.note : ((plan.note as string | null) ?? null),
        currency: (plan.currency as string) ?? "JOD",
        amount: fields.amount ?? plan.amount,
        amountMode: fields.amountMode ?? ((plan.amountMode as string) ?? "fixed"),
        freq: plan.freq,
        interval: plan.interval,
        byMonthDays: plan.byMonthDays,
        byWeekdays: plan.byWeekdays,
        endOfMonthPolicy: plan.endOfMonthPolicy,
        startDate: pivot,
        endDate: plan.endDate,
        // The remaining count travels with the new plan so a finite series
        // doesn't gain or lose occurrences by being split.
        count: plan.count ? movedCount : null,
        totalAmount: (plan.totalAmount as number | null) ?? null,
        downPayment: null,
        feeAmount: (plan.feeAmount as number | null) ?? null,
        status: "active",
        isSubscription: (plan.isSubscription as boolean) ?? false,
        seriesId: (plan.seriesId as string) ?? plan.id,
        parentPlanId: plan.id,
      },
    });

    await tx.occurrence.updateMany({
      where: { planId: plan.id, dueDate: { gte: pivot } },
      data: { planId: newPlan.id },
    });

    if (fields.amount !== undefined) {
      await tx.occurrence.updateMany({
        where: { planId: newPlan.id, isException: false, status: "due" },
        data: { plannedAmount: fields.amount },
      });
    }

    await tx.plan.update({
      where: { id: plan.id },
      data: {
        endDate: dayBefore,
        count: plan.count ? Math.max(0, plan.count - movedCount) : null,
        status: "completed",
      },
    });

    return newPlan.id;
  });
}

/**
 * When an already-paid occurrence is rewritten, the transaction it produced has
 * to move with it — otherwise the reports would still show the old figure.
 */
async function syncPaidTransaction(occurrenceId: string, fields: PlanEditableFields) {
  const occurrence = await db.occurrence.findUnique({
    where: { id: occurrenceId },
    select: {
      transaction: {
        select: { id: true, currency: true, date: true, amount: true, workspaceId: true },
      },
    },
  });
  const existing = occurrence?.transaction;
  if (!existing) return;

  // Moving the entry moves the money it recorded.
  const effectiveDate = fields.dueDate ?? existing.date;

  /*
   * baseAmount must be re-converted, not copied: on a USD account with a JOD
   * workspace the two differ, and copying would corrupt every report. The rate
   * is chosen by DATE, so a moved date can change the converted figure even
   * when the amount didn't — recompute whenever either one changed.
   */
  let amountFields = {};
  if (fields.amount !== undefined || fields.dueDate !== undefined) {
    const workspace = await db.workspace.findUniqueOrThrow({
      where: { id: existing.workspaceId },
      select: { currency: true },
    });
    const amount = fields.amount ?? existing.amount;
    const { baseAmount, fxRate } = await toBaseAmount(
      existing.workspaceId,
      amount,
      existing.currency,
      workspace.currency,
      effectiveDate,
    );
    amountFields = { amount, baseAmount, fxRate };
  }

  await db.transaction.update({
    where: { id: existing.id },
    data: {
      ...amountFields,
      ...(fields.dueDate !== undefined ? { date: fields.dueDate } : {}),
      ...(fields.accountId !== undefined ? { accountId: fields.accountId } : {}),
      ...(fields.areaId !== undefined ? { areaId: fields.areaId } : {}),
      ...(fields.categoryId !== undefined ? { categoryId: fields.categoryId } : {}),
      ...(fields.payee !== undefined ? { payee: fields.payee } : {}),
      ...(fields.note !== undefined ? { note: fields.note } : {}),
    },
  });
}

/** Delete at a scope, mirroring the edit scopes. */
export async function applyPlanDelete({
  occurrenceId,
  scope,
}: {
  occurrenceId: string;
  scope: EditScope;
}): Promise<void> {
  const occurrence = await db.occurrence.findUniqueOrThrow({
    where: { id: occurrenceId },
    include: { plan: true },
  });
  const planId = occurrence.planId;
  const pivot = occurrence.dueDate;

  // Deleting never silently erases money that was actually paid: the linked
  // transactions are removed explicitly along with their occurrences.
  const removeRange = async (where: object) => {
    const targets = await db.occurrence.findMany({
      where: { planId, ...where },
      select: { id: true, transactionId: true },
    });
    const transactionIds = targets.map((t) => t.transactionId).filter((id): id is string => !!id);

    await db.$transaction(async (tx) => {
      await tx.occurrence.deleteMany({ where: { id: { in: targets.map((t) => t.id) } } });
      if (transactionIds.length) {
        await tx.transaction.deleteMany({ where: { id: { in: transactionIds } } });
      }
    });
  };

  switch (scope) {
    case "this":
      await removeRange({ id: occurrenceId });
      break;

    case "this_and_future":
      await removeRange({ dueDate: { gte: pivot } });
      await db.plan.update({
        where: { id: planId },
        data: { endDate: pivot, status: "completed" },
      });
      break;

    case "all_past":
      await removeRange({ dueDate: { lte: pivot } });
      break;

    case "all":
      // Remove the recorded payments too, then the plan itself — consistent
      // with the other scopes, which all clear the transactions they created.
      await removeRange({});
      await db.plan.delete({ where: { id: planId } });
      break;
  }
}
