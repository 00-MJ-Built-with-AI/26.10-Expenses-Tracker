/**
 * Installment maths.
 *
 * Works in both directions, because people think in both directions:
 *   "1200 over 12 months"      → 100 a month
 *   "100 a month for 12 months" → 1200 total
 *
 * Everything is in minor units, and the schedule always sums back to the exact
 * total — the rounding remainder is pushed onto the final payment rather than
 * being silently lost.
 */

import { splitEvenly, sumMinor } from "./money";
import { addMonths, type PlainDate } from "./dates";
import type { Dictionary } from "./i18n";

export type InstallmentInput = {
  /** Full purchase price. Give this OR monthlyAmount. */
  totalAmount?: number | null;
  /** Payment per month. Give this OR totalAmount. */
  monthlyAmount?: number | null;
  /** Number of MONTHLY payments (not counting a down payment). */
  months: number;
  /** Paid up front, on the start date. 0 or null when there isn't one. */
  downPayment?: number | null;
  /** Interest / admin fee added on top of the price. Off by default. */
  feeAmount?: number | null;
};

export type InstallmentPlan = {
  /** Purchase price, excluding any fee. */
  totalAmount: number;
  /** What actually leaves your pocket in the end: total + fee. */
  totalPayable: number;
  /** The part spread over the monthly payments. */
  financedAmount: number;
  monthlyAmount: number;
  months: number;
  downPayment: number;
  feeAmount: number;
  /** One entry per monthly payment; the last absorbs the rounding remainder. */
  monthlyBreakdown: number[];
};

/**
 * Resolve whichever direction the user typed into a complete plan.
 * `monthlyAmount` wins if both are supplied, since it's the number people
 * usually get quoted by a shop.
 */
export function computeInstallment(input: InstallmentInput): InstallmentPlan {
  const months = Math.max(1, Math.floor(input.months || 1));
  const downPayment = Math.max(0, Math.floor(input.downPayment ?? 0));
  const feeAmount = Math.max(0, Math.floor(input.feeAmount ?? 0));

  let financedAmount: number;
  let totalAmount: number;

  if (input.monthlyAmount != null && input.monthlyAmount > 0) {
    financedAmount = Math.floor(input.monthlyAmount) * months;
    totalAmount = financedAmount + downPayment - feeAmount;
  } else {
    totalAmount = Math.max(0, Math.floor(input.totalAmount ?? 0));
    financedAmount = totalAmount + feeAmount - downPayment;
  }

  if (financedAmount < 0) financedAmount = 0;
  if (totalAmount < 0) totalAmount = 0;

  const monthlyBreakdown = splitEvenly(financedAmount, months);
  // The headline "per month" figure is the one repeated for most months, not
  // the odd final payment.
  const monthlyAmount = monthlyBreakdown[0] ?? 0;

  return {
    totalAmount,
    totalPayable: totalAmount + feeAmount,
    financedAmount,
    monthlyAmount,
    months,
    downPayment,
    feeAmount,
    monthlyBreakdown,
  };
}

export type ScheduleEntry = {
  /** 1-based. With a down payment, seq 1 IS the down payment. */
  seq: number;
  dueDate: PlainDate;
  amount: number;
  isDownPayment: boolean;
  /** "3 of 12" — counts monthly payments only. */
  label: { index: number; of: number } | null;
};

/**
 * Lay the plan out on the calendar.
 *
 * A down payment is its own entry on the start date, and the monthly payments
 * begin one month later — matching how "pay 500 now, then 12 × 100" actually
 * works in a shop.
 */
export function buildSchedule(plan: InstallmentPlan, startDate: PlainDate): ScheduleEntry[] {
  const entries: ScheduleEntry[] = [];
  const hasDownPayment = plan.downPayment > 0;

  if (hasDownPayment) {
    entries.push({
      seq: 1,
      dueDate: startDate,
      amount: plan.downPayment,
      isDownPayment: true,
      label: null,
    });
  }

  plan.monthlyBreakdown.forEach((amount, index) => {
    entries.push({
      seq: entries.length + 1,
      dueDate: addMonths(startDate, hasDownPayment ? index + 1 : index),
      amount,
      isDownPayment: false,
      label: { index: index + 1, of: plan.months },
    });
  });

  return entries;
}

/**
 * What position an occurrence holds in an installment plan.
 *
 * A down payment occupies slot 1, so the monthly payments start at `seq` 2 —
 * labelling straight from `seq` produces "Month 16 of 15". This shifts the
 * index past the down payment and reports that first slot for what it is.
 */
export function installmentPosition(
  seq: number,
  count: number | null,
  downPayment: number | null,
): { isDownPayment: true } | { index: number; of: number } | null {
  const hasDownPayment = (downPayment ?? 0) > 0;

  if (hasDownPayment && seq === 1) return { isDownPayment: true };
  if (!count) return null;

  const index = hasDownPayment ? seq - 1 : seq;
  if (index < 1 || index > count) return null;

  return { index, of: count };
}

/**
 * The same position rendered as text — "Down payment", or "Month 3 of 15" —
 * so every list labels an installment identically.
 */
export function installmentLabel(
  position: ReturnType<typeof installmentPosition>,
  t: Dictionary,
): string | null {
  if (!position) return null;
  if ("isDownPayment" in position) return t.installment.downPaymentLabel;
  return t.installment.monthOf(position.index, position.of);
}

export type PlanProgress = {
  paidCount: number;
  remainingCount: number;
  paidAmount: number;
  remainingAmount: number;
  /** 0-1, by amount rather than by count so an uneven schedule reads correctly. */
  ratio: number;
  nextDueDate: PlainDate | null;
};

export function planProgress(
  occurrences: Array<{ status: string; plannedAmount: number; dueDate: PlainDate }>,
): PlanProgress {
  const paid = occurrences.filter((o) => o.status === "paid");
  const outstanding = occurrences.filter((o) => o.status === "due");

  const paidAmount = sumMinor(paid.map((o) => o.plannedAmount));
  const remainingAmount = sumMinor(outstanding.map((o) => o.plannedAmount));
  const total = paidAmount + remainingAmount;

  const nextDueDate =
    outstanding.map((o) => o.dueDate).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))[0] ?? null;

  return {
    paidCount: paid.length,
    remainingCount: outstanding.length,
    paidAmount,
    remainingAmount,
    ratio: total > 0 ? paidAmount / total : 0,
    nextDueDate,
  };
}

/**
 * Settling the rest of a plan in one payment: how much is owed, and which
 * occurrences get closed out. The caller records one transaction for
 * `settlementAmount` and marks every id in `occurrenceIds` as paid.
 */
export function computeEarlyPayoff(
  occurrences: Array<{ id: string; status: string; plannedAmount: number }>,
): { settlementAmount: number; occurrenceIds: string[] } {
  const outstanding = occurrences.filter((o) => o.status === "due");
  return {
    settlementAmount: sumMinor(outstanding.map((o) => o.plannedAmount)),
    occurrenceIds: outstanding.map((o) => o.id),
  };
}

/**
 * Re-spread what's still owed after one instalment was edited to an unusual
 * amount, so the plan still adds up to the original total.
 *
 * `keepIds` are left exactly as they are (the ones already paid, plus the one
 * just edited); everything else is rebalanced evenly.
 */
export function rebalanceRemaining(
  occurrences: Array<{ id: string; status: string; plannedAmount: number }>,
  targetTotal: number,
  keepIds: string[],
): Map<string, number> {
  const keep = new Set(keepIds);
  const fixed = occurrences.filter((o) => keep.has(o.id) || o.status === "paid");
  const adjustable = occurrences.filter((o) => !keep.has(o.id) && o.status === "due");

  const fixedTotal = sumMinor(fixed.map((o) => o.plannedAmount));
  const remainder = targetTotal - fixedTotal;

  const result = new Map<string, number>();
  if (adjustable.length === 0) return result;

  const amounts = splitEvenly(Math.max(0, remainder), adjustable.length);
  adjustable.forEach((occurrence, index) => {
    result.set(occurrence.id, amounts[index] ?? 0);
  });
  return result;
}
