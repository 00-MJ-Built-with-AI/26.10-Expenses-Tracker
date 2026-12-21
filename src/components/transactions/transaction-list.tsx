"use client";

import { useState } from "react";

import { useI18n } from "@/lib/i18n/provider";
import { relativeDays, today } from "@/lib/dates";
import { TransactionRow, type TransactionRowData } from "./transaction-row";
import { TransactionEditor } from "./transaction-editor";

/**
 * Recorded activity, grouped by day, newest first. What's still to be paid has
 * its own list beside this one, soonest first — mixed together, years of future
 * installments sat above today.
 */
export function TransactionList({
  transactions,
  emptyMessage,
}: {
  transactions: TransactionRowData[];
  emptyMessage?: string;
}) {
  const { t, date: formatDate, money } = useI18n();
  const [editing, setEditing] = useState<TransactionRowData | null>(null);

  if (transactions.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
        {emptyMessage ?? t.common.nothingYet}
      </p>
    );
  }

  const days = new Map<string, TransactionRowData[]>();
  for (const transaction of transactions) {
    const day = days.get(transaction.date);
    if (day) day.push(transaction);
    else days.set(transaction.date, [transaction]);
  }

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

      {ordered.map(([day, rows]) => {
        // Transfers move money between your own accounts, so they aren't spending.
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
            </div>
          </div>
        );
      })}
    </div>
  );
}
