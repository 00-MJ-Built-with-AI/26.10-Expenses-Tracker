"use client";

import { IconBadge } from "@/components/ui/icon";
import { useI18n } from "@/lib/i18n/provider";
import type { BreakdownSlice } from "@/lib/reports";

/**
 * A ranked bar list rather than a pie chart: comparing lengths against a shared
 * baseline is far easier than comparing angles, and it scales to 20 categories
 * without becoming a colour-matching puzzle.
 */
export function BreakdownList({
  title,
  slices,
  total,
}: {
  title: string;
  slices: BreakdownSlice[];
  total: number;
}) {
  const { t, locale, money } = useI18n();

  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between px-1">
        <h2 className="font-semibold">{title}</h2>
        <span className="tnum text-sm text-muted">{money(total)}</span>
      </div>

      {slices.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
          {t.reports.noSpending}
        </p>
      ) : (
        <div className="card flex flex-col gap-3 p-3">
          {slices.map((slice) => (
            <div key={slice.id ?? "none"} className="flex items-center gap-3">
              <IconBadge name={slice.icon} color={slice.color} size="sm" />

              <div className="min-w-0 flex-1">
                <div className="mb-1 flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm">
                    {locale === "ar" && slice.nameAr ? slice.nameAr : slice.name}
                  </span>
                  <span className="tnum shrink-0 text-sm font-medium">
                    {money(slice.amount, { showCurrency: false })}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface2">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(2, Math.round(slice.share * 100))}%`,
                      backgroundColor: slice.color,
                    }}
                  />
                </div>
              </div>

              <span className="tnum w-9 shrink-0 text-end text-xs text-muted">
                {Math.round(slice.share * 100)}%
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
