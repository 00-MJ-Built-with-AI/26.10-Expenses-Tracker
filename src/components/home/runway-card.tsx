"use client";

import Link from "next/link";
import { CalendarX2, ShieldCheck, TrendingDown } from "lucide-react";

import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/cn";
import { relativeDays } from "@/lib/dates";
import type { Journey } from "@/lib/journey-walk";

/**
 * "I have 10k — until when?"
 *
 * The balance today, minus everything already scheduled, walked forward day by
 * day until it hits zero. Deliberately states what it does and doesn't count,
 * because the honest caveat is what makes the date usable: day-to-day spending
 * isn't in here, so the real day is this one or earlier — never later.
 */
export function RunwayCard({
  journey,
}: {
  journey: Pick<Journey, "balance" | "everyday" | "runsOutOn" | "lowest" | "until" | "today">;
}) {
  const { t, money, date: formatDate } = useI18n();

  const { runsOutOn, lowest, until: horizon, balance: startingBalance } = journey;
  const daysLeft = runsOutOn ? relativeDays(runsOutOn, journey.today) : null;
  const alreadyNegative = startingBalance < 0;
  const shortfall = Math.max(0, -startingBalance);
  const lowestBalance = lowest.balance;
  const lowestOn = lowest.date;

  // Red inside a month, amber inside a quarter — the point is to leave enough
  // warning to do something about it.
  const tone = alreadyNegative
    ? "urgent"
    : runsOutOn === null
      ? "safe"
      : daysLeft !== null && daysLeft <= 30
        ? "urgent"
        : daysLeft !== null && daysLeft <= 90
          ? "soon"
          : "ok";

  const accent =
    tone === "urgent"
      ? "text-expense"
      : tone === "soon"
        ? "text-warn"
        : tone === "safe"
          ? "text-income"
          : "text-ink";

  return (
    <Link
      href="/overview"
      className="card block p-4 transition hover:border-accent/40 active:scale-[0.99]"
    >
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <span className="text-sm text-muted">{t.reports.runway}</span>
        <span className="tnum shrink-0 text-xs text-muted">
          {money(startingBalance)}
        </span>
      </div>

      {alreadyNegative ? (
        /* No countdown to show: the money is already gone. Saying "runs out
           today" would imply there is something left until midnight. */
        <div className="flex items-start gap-3">
          <CalendarX2 className="mt-0.5 size-5 shrink-0 text-expense" />
          <div className="min-w-0">
            <div className="text-xl font-semibold text-expense lg:text-2xl">
              {t.reports.alreadyNegative}
            </div>
            <p className="mt-0.5 text-xs text-muted">
              {t.reports.alreadyNegativeBody(money(shortfall))}
            </p>
          </div>
        </div>
      ) : runsOutOn === null ? (
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-income" />
          <div className="min-w-0">
            <div className="font-semibold text-income">
              {t.reports.runwaySafe(formatDate(horizon, "medium"))}
            </div>
            <p className="mt-0.5 text-xs text-muted">
              {t.reports.runwaySafeBody}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3">
          <CalendarX2 className={cn("mt-0.5 size-5 shrink-0", accent)} />
          <div className="min-w-0 flex-1">
            <div className="text-xs text-muted">{t.reports.runsOutOn}</div>
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className={cn("text-xl font-semibold lg:text-2xl", accent)}>
                {formatDate(runsOutOn, "medium")}
              </span>
              {daysLeft !== null && (
                <span className={cn("text-sm", accent)}>
                  {t.reports.runsOutIn(daysLeft)}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* The low-water mark is its own fact: the balance can dip below zero for
          a week and recover when a salary lands, and that dip is the problem to
          solve even when the month ends fine. */}
      {lowestOn && lowestBalance < startingBalance && (
        <div className="mt-3 flex items-center gap-1.5 border-t border-line pt-2.5 text-xs text-muted">
          <TrendingDown className="size-3.5 shrink-0" />
          <span className="truncate">
            {t.reports.lowestPoint(
              money(lowestBalance),
              formatDate(lowestOn, "short"),
            )}
          </span>
        </div>
      )}

      <p className="mt-2 text-[11px] leading-snug text-muted">
        {journey.everyday > 0 ? t.reports.withEveryday(money(journey.everyday)) : t.reports.scheduledOnly}
      </p>
    </Link>
  );
}
