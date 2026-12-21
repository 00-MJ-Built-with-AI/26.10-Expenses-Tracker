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
export function ActiveFilters() {
  const { t, locale, date: formatDate } = useI18n();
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

  const q = searchParams.get("q");
  if (q) chips.push({ key: "q", label: `“${q}”` });

  const min = searchParams.get("min");
  const max = searchParams.get("max");
  if (min) chips.push({ key: "min", label: `≥ ${min}` });
  if (max) chips.push({ key: "max", label: `≤ ${max}` });

  if (chips.length === 0) return null;

  // On a wide screen the filter column already shows what's chosen.
  return (
    <div className="flex flex-wrap gap-1.5 lg:hidden">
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
  );
}
