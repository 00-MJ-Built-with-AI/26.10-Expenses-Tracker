"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { IconBadge } from "@/components/ui/icon";
import { useI18n } from "@/lib/i18n/provider";
import { NONE } from "@/lib/filters";
import { cn } from "@/lib/cn";
import type { GroupDimension, GroupSlice } from "@/lib/grouping";

/**
 * The grouped view: one row per area, category or account, biggest spend first.
 *
 * Every row is a link back into the list view filtered to that group, so
 * "where did the money go?" and "show me exactly those entries" are one tap
 * apart. The current period is carried across, so drilling in never silently
 * widens the date range.
 */
export function GroupList({
  slices,
  by,
  totalExpense,
}: {
  slices: GroupSlice[];
  by: GroupDimension;
  totalExpense: number;
}) {
  const { t, locale, money } = useI18n();
  const searchParams = useSearchParams();

  if (slices.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-4 py-12 text-center text-sm text-muted">
        {t.txn.emptyGroup}
      </p>
    );
  }

  const linkFor = (slice: GroupSlice) => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("view");
    params.delete("by");
    // The groups add up recorded money, so the entries behind them are paid ones.
    params.set("paid", "1");
    // `none` is the untagged bucket; accounts always have an id.
    params.set(by, slice.id ?? NONE);
    return `/transactions?${params.toString()}`;
  };

  return (
    <div className="card divide-y divide-line/60 p-1">
      {slices.map((slice) => (
        <Link
          key={slice.id ?? "none"}
          href={linkFor(slice)}
          className="flex items-center gap-3 rounded-xl px-2 py-3 transition active:bg-surface2 hover:bg-surface2"
        >
          <IconBadge name={slice.icon} color={slice.color} />

          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate font-medium">
                {locale === "ar" && slice.nameAr ? slice.nameAr : slice.name}
              </span>
              <span className="tnum shrink-0 font-semibold">
                {money(slice.expense, { showCurrency: false })}
              </span>
            </div>

            <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs text-muted">
              <span className="truncate">
                {slice.subtitle ? `${slice.subtitle} · ` : ""}
                {t.txn.entries(slice.count)}
                {slice.income > 0 && (
                  <span className="text-income"> · +{money(slice.income, { showCurrency: false })}</span>
                )}
              </span>
              <span className="tnum shrink-0">
                {totalExpense > 0 ? `${Math.round(slice.share * 100)}%` : ""}
              </span>
            </div>

            <div className="h-1.5 overflow-hidden rounded-full bg-surface2">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(slice.expense > 0 ? 2 : 0, Math.round(slice.share * 100))}%`,
                  backgroundColor: slice.color,
                }}
              />
            </div>
          </div>

          <ChevronLeft className={cn("size-4 shrink-0 rotate-180 text-muted flip-rtl")} />
        </Link>
      ))}
    </div>
  );
}
