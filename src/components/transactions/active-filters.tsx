"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";

import { usePickerData } from "@/components/quick-add/quick-add-provider";
import { useI18n } from "@/lib/i18n/provider";
import { displayName } from "@/lib/display";
import { NONE } from "@/lib/filters";

/**
 * Shows what's currently being filtered, with a way to drop each one.
 *
 * Without this, arriving from the Groups view leaves you looking at a subset
 * with no visible explanation of why — the classic "why is my data missing?"
 * bug that isn't a bug.
 */
export function ActiveFilters({
  count,
  totalExpense,
  totalIncome,
}: {
  count: number;
  totalExpense: number;
  totalIncome: number;
}) {
  const { t, locale, money, date: formatDate } = useI18n();
  const data = usePickerData();
  const router = useRouter();
  const searchParams = useSearchParams();

  const remove = (key: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete(key);
    const query = params.toString();
    router.push(query ? `/transactions?${query}` : "/transactions");
  };

  const nameFor = (key: "area" | "category" | "account", id: string) => {
    if (id === NONE) return key === "area" ? t.txn.unassigned : t.txn.uncategorised;
    const source =
      key === "area" ? data.areas : key === "category" ? data.categories : data.accounts;
    const found = source.find((item) => item.id === id);
    return found ? displayName(found, locale) : id;
  };

  const chips: Array<{ key: string; label: string }> = [];

  for (const key of ["area", "category", "account"] as const) {
    const value = searchParams.get(key);
    if (value) chips.push({ key, label: nameFor(key, value) });
  }

  const type = searchParams.get("type");
  if (type && type in t.txn) {
    chips.push({ key: "type", label: (t.txn as unknown as Record<string, string>)[type] });
  }

  const from = searchParams.get("from");
  const to = searchParams.get("to");
  if (from) chips.push({ key: "from", label: `${t.common.from} ${formatDate(from, "short")}` });
  if (to) chips.push({ key: "to", label: `${t.common.to} ${formatDate(to, "short")}` });

  const min = searchParams.get("min");
  const max = searchParams.get("max");
  if (min) chips.push({ key: "min", label: `≥ ${min}` });
  if (max) chips.push({ key: "max", label: `≤ ${max}` });

  const hasTotals = totalExpense > 0 || totalIncome > 0;

  if (chips.length === 0 && !hasTotals) return null;

  return (
    <div className="flex flex-col gap-2">
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => remove(chip.key)}
              aria-label={`${t.txn.clearOne}: ${chip.label}`}
              className="chip chip-active gap-1 py-1 text-xs"
            >
              <span className="max-w-[10rem] truncate">{chip.label}</span>
              <X className="size-3.5 opacity-70" />
            </button>
          ))}
        </div>
      )}

      {hasTotals && (
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-1 text-xs text-muted">
          <span>{t.txn.results(count)}</span>
          {totalExpense > 0 && (
            <span>
              {t.txn.filteredTotal}:{" "}
              <span className="tnum font-medium text-ink">−{money(totalExpense)}</span>
            </span>
          )}
          {totalIncome > 0 && (
            <span className="tnum text-income">+{money(totalIncome)}</span>
          )}
        </div>
      )}
    </div>
  );
}
