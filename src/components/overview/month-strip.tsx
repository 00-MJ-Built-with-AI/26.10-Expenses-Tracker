"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";

import { useI18n } from "@/lib/i18n/provider";
import { addDays } from "@/lib/dates";
import { cn } from "@/lib/cn";
import type { JourneyMonth } from "@/lib/journey-walk";

/**
 * What's in hand as each month begins, green while there's money and red once
 * there isn't. An arrow says the same thing, for anyone who can't tell the two
 * colours apart.
 */
const GRID = "grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))]";

export function MonthStrip({
  months,
  onPick,
}: {
  months: Array<Pick<JourneyMonth, "start" | "end" | "opening">>;
  /** On Overview, goes to the month below. Elsewhere, opens Overview. */
  onPick?: (start: string) => void;
}) {
  const { t, money, month: formatMonth } = useI18n();

  return (
    <section>
      <h2 className="mb-2 px-1 font-semibold">{t.overview.startOfMonth}</h2>
      <div className={GRID}>
        {months.map((month) => {
          const good = month.opening >= 0;
          const Arrow = good ? ArrowUp : ArrowDown;
          const className = cn(
            "block rounded-xl border px-3 py-2 text-start transition hover:brightness-125",
            good ? "border-income/30 bg-income-soft" : "border-expense/30 bg-expense-soft",
          );
          const body = (
            <>
              {/* A salary-day month is named for the month it mostly covers. */}
              <span className="block truncate text-xs text-muted">{formatMonth(addDays(month.start, 14))}</span>
              <span className={cn("tnum flex items-center gap-1 font-semibold", good ? "text-income" : "text-expense")}>
                <Arrow className="size-3.5 shrink-0" />
                {money(month.opening, { showCurrency: false })}
              </span>
            </>
          );
          return onPick ? (
            <button key={month.start} type="button" onClick={() => onPick(month.start)} className={className}>
              {body}
            </button>
          ) : (
            <Link key={month.start} href={`/overview#m-${month.start}`} className={className}>
              {body}
            </Link>
          );
        })}
      </div>
    </section>
  );
}

/** What comes in and what goes out, month by month. Tinted by which is bigger. */
export function FlowStrip({
  months,
  onPick,
}: {
  months: Array<Pick<JourneyMonth, "start" | "in" | "out">>;
  onPick: (start: string) => void;
}) {
  const { t, money, month: formatMonth } = useI18n();
  const signed = (minor: number) => money(minor, { showCurrency: false, signed: true });

  return (
    <section>
      <h2 className="mb-2 px-1 font-semibold">{t.overview.inAndOut}</h2>
      <div className={GRID}>
        {months.map((month) => (
          <button
            key={month.start}
            type="button"
            onClick={() => onPick(month.start)}
            className={cn(
              "block rounded-xl border px-3 py-2 text-start transition hover:brightness-125",
              month.in >= month.out ? "border-income/30 bg-income-soft" : "border-expense/30 bg-expense-soft",
            )}
          >
            <span className="block truncate text-xs text-muted">{formatMonth(addDays(month.start, 14))}</span>
            <span className="tnum mt-0.5 grid grid-cols-[auto_1fr] items-baseline gap-x-2 text-sm font-semibold">
              <span className="text-xs font-normal text-muted">{t.overview.in}</span>
              <span className={cn("text-end", month.in ? "text-income" : "text-muted")}>{signed(month.in)}</span>
              <span className="text-xs font-normal text-muted">{t.overview.out}</span>
              <span className={cn("text-end", month.out ? "text-expense" : "text-muted")}>{signed(-month.out)}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
