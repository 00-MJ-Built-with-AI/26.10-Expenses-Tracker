"use client";

import { useState } from "react";
import { CalendarClock } from "lucide-react";

import { useI18n } from "@/lib/i18n/provider";
import { installmentLabel, installmentPosition } from "@/lib/installments";
import { relativeDays, today } from "@/lib/dates";
import { displayTitle } from "@/lib/display";
import { IconBadge } from "@/components/ui/icon";
import { ConfirmPaymentSheet } from "@/components/due/confirm-payment-sheet";
import { cn } from "@/lib/cn";
import type { DueOccurrence } from "@/lib/queries";
import { TransactionRow, type TransactionRowData } from "./transaction-row";
import { TransactionEditor } from "./transaction-editor";

/**
 * Activity, grouped by day, newest first.
 *
 * Recorded transactions and still-unpaid plan occurrences share the list: a
 * recurring bill or an installment is money you owe on a date, so hiding it
 * until it's paid makes the coming weeks look emptier than they are. Scheduled
 * rows are visually distinct and don't count towards the day's spend total,
 * because that money hasn't moved yet.
 */
export function TransactionList({
  transactions,
  scheduled = [],
  emptyMessage,
}: {
  transactions: TransactionRowData[];
  scheduled?: DueOccurrence[];
  emptyMessage?: string;
}) {
  const { t, date: formatDate, money } = useI18n();
  const [editing, setEditing] = useState<TransactionRowData | null>(null);
  const [paying, setPaying] = useState<DueOccurrence | null>(null);

  if (transactions.length === 0 && scheduled.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
        {emptyMessage ?? t.common.nothingYet}
      </p>
    );
  }

  const days = new Map<string, { rows: TransactionRowData[]; due: DueOccurrence[] }>();
  const bucket = (day: string) => {
    let entry = days.get(day);
    if (!entry) {
      entry = { rows: [], due: [] };
      days.set(day, entry);
    }
    return entry;
  };

  for (const transaction of transactions) bucket(transaction.date).rows.push(transaction);
  for (const occurrence of scheduled) bucket(occurrence.dueDate).due.push(occurrence);

  const ordered = [...days.entries()].sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0));

  const dayLabel = (day: string) => {
    const offset = relativeDays(day, today());
    if (offset === 0) return t.common.today;
    if (offset === -1) return t.common.yesterday;
    if (offset === 1) return t.common.tomorrow;
    return formatDate(day, "medium");
  };

  return (
    <div className="flex flex-col gap-4">
      {editing && (
        <TransactionEditor
          key={editing.id}
          transaction={editing}
          onClose={() => setEditing(null)}
        />
      )}

      {paying && (
        <ConfirmPaymentSheet
          key={paying.id}
          occurrence={paying}
          onClose={() => setPaying(null)}
        />
      )}

      {ordered.map(([day, { rows, due }]) => {
        // Transfers move money between your own accounts, and scheduled items
        // haven't been paid — neither belongs in a day's spend total.
        const dayTotal = rows
          .filter((row) => row.type === "expense")
          .reduce((sum, row) => sum + row.amount, 0);

        return (
          <div key={day}>
            <div className="flex items-baseline justify-between px-2 pb-1">
              <span className="text-xs font-medium uppercase tracking-wide text-muted">
                {dayLabel(day)}
              </span>
              {dayTotal > 0 && (
                <span className="tnum text-xs text-muted">
                  −{money(dayTotal, { showCurrency: false })}
                </span>
              )}
            </div>

            <div className="card divide-y divide-line/60 p-1">
              {rows.map((transaction) => (
                <TransactionRow
                  key={transaction.id}
                  transaction={transaction}
                  onSelect={() => setEditing(transaction)}
                />
              ))}

              {due.map((occurrence) => (
                <ScheduledRow key={occurrence.id} occurrence={occurrence} onPay={setPaying} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ScheduledRow({
  occurrence,
  onPay,
}: {
  occurrence: DueOccurrence;
  onPay: (occurrence: DueOccurrence) => void;
}) {
  const { t, locale, money, date: formatDate } = useI18n();
  const overdue = relativeDays(occurrence.dueDate, today()) < 0;
  const isIncome = occurrence.plan.txType === "income";

  const position =
    occurrence.plan.kind === "installment"
      ? installmentLabel(
          installmentPosition(occurrence.seq, occurrence.plan.count, occurrence.plan.downPayment),
          t,
        )
      : null;

  return (
    <div className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-surface2/60">
      <IconBadge
        name={occurrence.plan.category?.icon ?? occurrence.plan.account?.icon}
        color={occurrence.plan.category?.color ?? occurrence.plan.account?.color}
        className="opacity-70"
      />

      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-muted">
          {displayTitle(occurrence.plan, locale)}
        </span>
        <span className="flex items-center gap-1.5 text-xs">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5",
              overdue ? "bg-expense-soft text-expense" : "bg-surface2 text-muted",
            )}
          >
            <CalendarClock className="size-3" />
            {t.txn.scheduled}
          </span>
          <span className="truncate text-muted">
            {t.txn.dueOn(formatDate(occurrence.dueDate, "short"))}
            {position ? ` · ${position}` : ""}
          </span>
        </span>
      </span>

      <span
        className={cn(
          "tnum shrink-0 font-semibold text-muted",
          overdue && "text-expense",
        )}
      >
        {isIncome ? "+" : "−"}
        {money(occurrence.plannedAmount, {
          currency: occurrence.plan.currency,
          showCurrency: false,
        })}
      </span>

      <button
        type="button"
        onClick={() => onPay(occurrence)}
        className="shrink-0 rounded-lg border border-line px-2.5 py-1.5 text-xs text-muted transition hover:border-accent hover:text-accent active:scale-95"
      >
        {t.due.markPaid}
      </button>
    </div>
  );
}
