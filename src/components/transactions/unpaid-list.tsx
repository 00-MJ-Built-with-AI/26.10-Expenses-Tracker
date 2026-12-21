"use client";

import { useState } from "react";

import { DueList } from "@/components/due/due-list";
import { useI18n } from "@/lib/i18n/provider";
import { monthKey, today } from "@/lib/dates";
import { cn } from "@/lib/cn";
import type { DebtRecord, DueOccurrence } from "@/lib/queries";

/** Months shown before "show all": installments can run for years. */
const FIRST = 6;

/**
 * What's still to pay, month by month with each month's total — debts among the
 * bills, because they're owed just the same. Anything late comes first, and
 * debts nobody put a date on come last. Side by side when it has the room.
 */
export function UnpaidList({
  occurrences,
  debts,
  columns,
}: {
  occurrences: DueOccurrence[];
  debts: DebtRecord[];
  columns: boolean;
}) {
  const { t, money, month: formatMonth } = useI18n();
  const [all, setAll] = useState(false);

  if (occurrences.length + debts.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
        {t.txn.nothingUnpaid}
      </p>
    );
  }

  type Group = { bills: DueOccurrence[]; debts: DebtRecord[]; total: number };
  const groups = new Map<string, Group>();
  const groupFor = (date: string | null) => {
    const key = date === null ? "undated" : date < today() ? "late" : monthKey(date);
    if (!groups.has(key)) groups.set(key, { bills: [], debts: [], total: 0 });
    return groups.get(key)!;
  };
  for (const bill of occurrences) {
    const group = groupFor(bill.dueDate);
    group.bills.push(bill);
    group.total += bill.plan.txType === "income" ? -bill.plannedAmount : bill.plannedAmount;
  }
  for (const debt of debts) {
    const group = groupFor(debt.dueDate);
    group.debts.push(debt);
    group.total += (debt.direction === "lent" ? -1 : 1) * (debt.amount - debt.settledAmount);
  }

  const place = (key: string) => (key === "late" ? "0" : key === "undated" ? "9" : `1${key}`);
  const ordered = [...groups.entries()].sort(([a], [b]) => place(a).localeCompare(place(b)));
  // Undated debts always show: tucked behind "show all" they'd be forgotten,
  // and nothing else will ever bring them up.
  const entries = ordered.filter(([key]) => key !== "undated");
  const undated = ordered.filter(([key]) => key === "undated");
  const shown = [...(all ? entries : entries.slice(0, FIRST)), ...undated];

  return (
    <div className="flex flex-col gap-3">
      <div className={cn("grid items-start gap-4", columns && "xl:grid-cols-2")}>
        {shown.map(([key, group], index) => (
            // A phone starts with two groups; the button below brings the rest.
            <section key={key} className={cn(!all && index >= 2 && key !== "undated" && "max-lg:hidden")}>
              <div className="mb-1 flex items-baseline justify-between px-2">
                <h3
                  className={cn(
                    "text-xs font-medium uppercase tracking-wide",
                    key === "late" ? "text-expense" : "text-muted",
                  )}
                >
                  {key === "late"
                    ? t.home.overdue
                    : key === "undated"
                      ? t.debts.noDueDate
                      : formatMonth(`${key}-01`)}
                </h3>
                {/* Money coming in is taken off, so this is what the month costs. */}
                <span className={cn("tnum text-xs", group.total < 0 ? "text-income" : "text-muted")}>
                  {group.total < 0 && "+"}
                  {money(Math.abs(group.total), { showCurrency: false })}
                </span>
              </div>
              <DueList occurrences={group.bills} debts={group.debts} />
            </section>
        ))}
      </div>

      {!all && entries.length > 2 && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className={cn("text-sm text-muted transition hover:text-accent", entries.length <= FIRST && "lg:hidden")}
        >
          {t.txn.showAll(occurrences.length + debts.length)}
        </button>
      )}
    </div>
  );
}
