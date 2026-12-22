"use client";

import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/cn";
import type { JourneyMonth } from "@/lib/journey-walk";

export function ForecastCard({
  startingBalance,
  months,
  everyday,
}: {
  startingBalance: number;
  months: JourneyMonth[];
  everyday: number;
}) {
  const { t, money, month: formatMonth } = useI18n();

  return (
    <section>
      <div className="mb-2 px-1">
        <h2 className="font-semibold">{t.reports.forecast}</h2>
        <p className="text-xs text-muted">{everyday > 0 ? t.reports.withEveryday(money(everyday)) : t.reports.scheduledOnly}</p>
      </div>

      <div className="card flex flex-col gap-3 p-3">
        <div className="flex items-baseline justify-between border-b border-line pb-3">
          <span className="text-sm text-muted">{t.home.totalBalance}</span>
          <span
            className={cn("tnum font-semibold", startingBalance < 0 ? "text-expense" : "text-ink")}
          >
            {money(startingBalance)}
          </span>
        </div>

        {months.map((cycle, index) => (
          <div key={cycle.start} className="flex items-center gap-3">
            <span className="w-24 shrink-0 truncate text-sm text-muted">
              {index === 0 ? t.reports.thisCycle : formatMonth(cycle.start)}
            </span>

            <span className="flex min-w-0 flex-1 items-center justify-end gap-2 text-xs">
              {cycle.in > 0 && (
                <span className="tnum text-income">
                  +{money(cycle.in, { showCurrency: false })}
                </span>
              )}
              {cycle.out > 0 && (
                <span className="tnum text-expense">
                  −{money(cycle.out, { showCurrency: false })}
                </span>
              )}
            </span>

            <span
              className={cn(
                "tnum w-24 shrink-0 text-end text-sm font-medium",
                cycle.closing < 0 ? "text-expense" : "text-ink",
              )}
            >
              {money(cycle.closing, { showCurrency: false })}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
