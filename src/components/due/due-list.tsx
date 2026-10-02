"use client";

import { useState } from "react";
import Link from "next/link";
import { AlarmClock } from "lucide-react";

import { IconBadge } from "@/components/ui/icon";
import { ConfirmPaymentSheet } from "./confirm-payment-sheet";
import { useI18n } from "@/lib/i18n/provider";
import { displayTitle } from "@/lib/display";
import { installmentLabel, installmentPosition } from "@/lib/installments";
import { relativeDays, today } from "@/lib/dates";
import { cn } from "@/lib/cn";
import type { DueOccurrence } from "@/lib/queries";

/**
 * Everything that wants paying. Overdue items are tinted red and sorted first —
 * the whole reason this list exists is so nothing quietly slips past its date.
 */
export function DueList({
  occurrences,
  compact = false,
}: {
  occurrences: DueOccurrence[];
  compact?: boolean;
}) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<DueOccurrence | null>(null);

  if (occurrences.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
        {t.home.nothingDue}
      </p>
    );
  }

  // Six rather than four: with a three-month horizon a couple of plans already
  // fill the list, and cutting at four hid next month entirely.
  const rows = compact ? occurrences.slice(0, 6) : occurrences;

  return (
    <>
      <div className="card divide-y divide-line/60 p-1">
        {rows.map((occurrence) => (
          <DueRow key={occurrence.id} occurrence={occurrence} onSelect={setSelected} />
        ))}
      </div>

      <ConfirmPaymentSheet
        key={selected?.id ?? "none"}
        occurrence={selected}
        onClose={() => setSelected(null)}
      />
    </>
  );
}

function DueRow({
  occurrence,
  onSelect,
}: {
  occurrence: DueOccurrence;
  onSelect: (occurrence: DueOccurrence) => void;
}) {
  const { t, locale, money, date: formatDate } = useI18n();
  const offset = relativeDays(occurrence.dueDate, today());
  const overdue = offset < 0;

  const timing = overdue
    ? t.due.daysLate(Math.abs(offset))
    : offset === 0
      ? t.home.dueToday
      : t.due.inDays(offset);

  const estimated = occurrence.plan.amountMode === "variable";

  const position =
    occurrence.plan.kind === "installment"
      ? installmentLabel(
          installmentPosition(occurrence.seq, occurrence.plan.count, occurrence.plan.downPayment),
          t,
        )
      : null;

  return (
    <div className="flex items-center gap-3 px-2 py-2.5">
      <IconBadge
        name={occurrence.plan.category?.icon ?? occurrence.plan.account?.icon}
        color={occurrence.plan.category?.color ?? occurrence.plan.account?.color}
      />

      <Link href={`/plans/${occurrence.plan.id}`} className="min-w-0 flex-1">
        <span className="block truncate font-medium">
          {displayTitle(occurrence.plan, locale)}
        </span>
        <span className="flex items-center gap-1.5 text-xs">
          <span className={cn(overdue ? "text-expense" : "text-muted")}>
            {overdue ? <AlarmClock className="me-0.5 inline size-3" /> : null}
            {timing}
          </span>
          <span className="text-muted">·</span>
          <span className="text-muted">{formatDate(occurrence.dueDate, "short")}</span>
          {position && (
            <>
              <span className="text-muted">·</span>
              <span className="text-muted">{position}</span>
            </>
          )}
        </span>
      </Link>

      <button
        type="button"
        onClick={() => onSelect(occurrence)}
        className={cn(
          "shrink-0 rounded-xl px-3 py-2 text-end transition active:scale-95",
          overdue ? "bg-expense-soft" : "bg-surface2",
        )}
      >
        <span className="tnum block font-semibold">
          {money(occurrence.plannedAmount, {
            currency: occurrence.plan.currency,
            showCurrency: false,
          })}
        </span>
        <span className="block text-[10px] text-muted">
          {estimated ? t.plans.estimated : t.due.markPaid}
        </span>
      </button>
    </div>
  );
}

