"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { useI18n } from "@/lib/i18n/provider";
import { addMonths, today, type PlainDate } from "@/lib/dates";

/**
 * Moves the report window one financial cycle at a time. The anchor date lives
 * in the URL so a particular month can be linked to, reloaded, or shared.
 */
export function MonthNav({ anchor, cycleStart }: { anchor: PlainDate; cycleStart: PlainDate }) {
  const { month: formatMonth, t } = useI18n();

  const previous = addMonths(cycleStart, -1);
  const next = addMonths(cycleStart, 1);
  const isCurrent = next > today();

  return (
    <div className="flex items-center justify-between">
      <Link
        href={`/reports?d=${previous}`}
        aria-label={t.common.back}
        className="rounded-lg p-2 text-muted transition active:bg-surface2"
      >
        <ChevronLeft className="size-5 flip-rtl" />
      </Link>

      <span className="font-semibold">{formatMonth(anchor)}</span>

      {isCurrent ? (
        <span className="p-2 opacity-25">
          <ChevronRight className="size-5 flip-rtl" />
        </span>
      ) : (
        <Link
          href={`/reports?d=${next}`}
          className="rounded-lg p-2 text-muted transition active:bg-surface2"
        >
          <ChevronRight className="size-5 flip-rtl" />
        </Link>
      )}
    </div>
  );
}
