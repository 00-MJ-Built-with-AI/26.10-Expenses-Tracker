"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { CreditCard, Layers, List, Tag, LayoutGrid } from "lucide-react";

import { useI18n } from "@/lib/i18n/provider";
import { cycleRange, addMonths, plainDate, parts, today } from "@/lib/dates";
import { cn } from "@/lib/cn";
import type { GroupDimension } from "@/lib/grouping";

/**
 * Switches the activity screen between the chronological list and the grouped
 * view, and offers the periods people actually ask for.
 *
 * Both views read the same query string, so flipping between them keeps every
 * filter — and the period chips are just shortcuts that write `from`/`to`, the
 * exact params the filter sheet and the CSV export already use.
 */
export function ViewSwitcher({ monthStartDay }: { monthStartDay: number }) {
  const { t } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();

  const view = searchParams.get("view") === "groups" ? "groups" : "list";
  const by = (searchParams.get("by") ?? "category") as GroupDimension;
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";

  const push = (entries: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(entries)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const query = params.toString();
    router.push(query ? `/transactions?${query}` : "/transactions");
  };

  const periods = (() => {
    const now = today();
    const thisCycle = cycleRange(now, monthStartDay);
    const previous = cycleRange(addMonths(thisCycle.start, -1), monthStartDay);
    const { year } = parts(now);

    return [
      { id: "month", label: t.txn.thisMonth, from: thisCycle.start, to: thisCycle.end },
      { id: "last", label: t.txn.lastMonth, from: previous.start, to: previous.end },
      { id: "year", label: t.txn.thisYear, from: plainDate(year, 1, 1), to: plainDate(year, 12, 31) },
      { id: "all", label: t.txn.allTime, from: "", to: "" },
    ];
  })();

  const activePeriod =
    periods.find((period) => period.from === from && period.to === to)?.id ??
    (from || to ? "custom" : "all");

  const dimensions: Array<{ id: GroupDimension; label: string; icon: typeof Tag }> = [
    { id: "category", label: t.common.category, icon: Tag },
    { id: "area", label: t.common.area, icon: Layers },
    { id: "account", label: t.common.account, icon: CreditCard },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1 sm:max-w-xs">
        <button
          type="button"
          onClick={() => push({ view: null })}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition",
            view === "list" ? "bg-accent text-white" : "text-muted",
          )}
        >
          <List className="size-4" />
          {t.txn.viewList}
        </button>
        <button
          type="button"
          onClick={() => push({ view: "groups" })}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition",
            view === "groups" ? "bg-accent text-white" : "text-muted",
          )}
        >
          <LayoutGrid className="size-4" />
          {t.txn.viewGroups}
        </button>
      </div>

      {view === "groups" && (
        <div className="flex flex-wrap gap-1.5">
          {dimensions.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => push({ by: id })}
              className={cn("chip", by === id && "chip-active")}
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
        {periods.map((period) => (
          <button
            key={period.id}
            type="button"
            onClick={() => push({ from: period.from || null, to: period.to || null })}
            className={cn("chip", activePeriod === period.id && "chip-active")}
          >
            {period.label}
          </button>
        ))}
      </div>
    </div>
  );
}
