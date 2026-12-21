"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { CreditCard, Layers, List, Tag, LayoutGrid } from "lucide-react";

import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/cn";
import type { GroupDimension } from "@/lib/grouping";

/**
 * Switches the activity screen between the chronological list and the grouped
 * view. Both read the same query string, so flipping keeps every filter.
 */
export function ViewSwitcher() {
  const { t } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();

  const view = searchParams.get("view") === "groups" ? "groups" : "list";
  const by = (searchParams.get("by") ?? "category") as GroupDimension;

  const push = (entries: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(entries)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const query = params.toString();
    router.push(query ? `/transactions?${query}` : "/transactions");
  };

  const dimensions: Array<{ id: GroupDimension; label: string; icon: typeof Tag }> = [
    { id: "category", label: t.common.category, icon: Tag },
    { id: "area", label: t.common.area, icon: Layers },
    { id: "account", label: t.common.account, icon: CreditCard },
  ];

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1 sm:max-w-xs lg:w-56">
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
    </div>
  );
}
