"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, Search, SlidersHorizontal, X } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { OptionPicker, type Option } from "@/components/ui/option-picker";
import { usePickerData } from "@/components/quick-add/quick-add-provider";
import { useI18n } from "@/lib/i18n/provider";
import { displayName } from "@/lib/display";
import { cn } from "@/lib/cn";
import { TRANSACTION_TYPES } from "@/lib/enums";

/**
 * Search box plus a filter sheet. Every choice is written to the URL, which is
 * also what the CSV export reads — so "export" always means "export what I'm
 * looking at".
 */
export function FilterBar() {
  const { t, locale, currency } = useI18n();
  const data = usePickerData();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [open, setOpen] = useState(false);
  const [picker, setPicker] = useState<"area" | "category" | "account" | null>(null);

  const current = (key: string) => searchParams.get(key) ?? "";
  const [q, setQ] = useState(current("q"));

  // Draft state, so the sheet only changes the URL when "show results" is hit.
  const [from, setFrom] = useState(current("from"));
  const [to, setTo] = useState(current("to"));
  const [type, setType] = useState(current("type"));
  const [areaId, setAreaId] = useState<string | null>(current("area") || null);
  const [categoryId, setCategoryId] = useState<string | null>(current("category") || null);
  const [accountId, setAccountId] = useState<string | null>(current("account") || null);
  const [min, setMin] = useState(current("min"));
  const [max, setMax] = useState(current("max"));

  const activeCount = ["from", "to", "type", "area", "category", "account", "min", "max"].filter(
    (key) => searchParams.get(key),
  ).length;

  const push = (entries: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(entries)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const query = params.toString();
    router.push(query ? `/transactions?${query}` : "/transactions");
  };

  const apply = () => {
    push({ from, to, type, area: areaId, category: categoryId, account: accountId, min, max });
    setOpen(false);
  };

  const clear = () => {
    setFrom(""); setTo(""); setType("");
    setAreaId(null); setCategoryId(null); setAccountId(null);
    setMin(""); setMax("");
    router.push(q ? `/transactions?q=${encodeURIComponent(q)}` : "/transactions");
    setOpen(false);
  };

  const toOptions = (items: Array<{ id: string; name: string; nameAr: string | null; icon: string; color: string }>): Option[] =>
    items.map((item) => ({
      id: item.id, label: displayName(item, locale), icon: item.icon, color: item.color,
    }));

  const selectedArea = data.areas.find((a) => a.id === areaId) ?? null;
  const selectedCategory = data.categories.find((c) => c.id === categoryId) ?? null;
  const selectedAccount = data.accounts.find((a) => a.id === accountId) ?? null;

  const exportHref = `/api/export${searchParams.toString() ? `?${searchParams}` : ""}`;

  return (
    <>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted" />
          <input
            value={q}
            onChange={(event) => setQ(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") push({ q: q || null });
            }}
            onBlur={() => push({ q: q || null })}
            placeholder={t.txn.searchHint}
            className="field ps-9"
          />
          {q && (
            <button
              type="button"
              aria-label={t.common.close}
              onClick={() => {
                setQ("");
                push({ q: null });
              }}
              className="absolute inset-y-0 end-2 my-auto rounded-lg p-1 text-muted"
            >
              <X className="size-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t.common.filter}
          className={cn(
            "relative rounded-xl border border-line p-2.5 transition active:scale-95",
            activeCount > 0 ? "border-accent bg-accent-soft text-accent" : "bg-surface2 text-muted",
          )}
        >
          <SlidersHorizontal className="size-5" />
          {activeCount > 0 && (
            <span className="absolute -end-1 -top-1 flex size-4 items-center justify-center rounded-full bg-accent text-[10px] text-white">
              {activeCount}
            </span>
          )}
        </button>

        <a
          href={exportHref}
          aria-label={t.txn.exportCsv}
          className="rounded-xl border border-line bg-surface2 p-2.5 text-muted transition active:scale-95"
        >
          <Download className="size-5" />
        </a>
      </div>

      <Sheet open={open && picker === null} onClose={() => setOpen(false)} title={t.common.filter}>
        <div className="flex flex-col gap-4 p-4">
          <div>
            <span className="label">{t.common.type}</span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setType("")}
                className={cn("chip", type === "" && "chip-active")}
              >
                {t.txn.anyType}
              </button>
              {TRANSACTION_TYPES.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setType(value)}
                  className={cn("chip", type === value && "chip-active")}
                >
                  {t.txn[value]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="label">{t.txn.dateRange}</span>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="field" />
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="field" />
            </div>
          </div>

          <div>
            <span className="label">{t.txn.amountRange}</span>
            <div className="grid grid-cols-2 gap-2">
              <input
                inputMode="decimal"
                value={min}
                onChange={(e) => setMin(e.target.value)}
                placeholder={`${t.common.from} (${currency})`}
                className="field tnum"
              />
              <input
                inputMode="decimal"
                value={max}
                onChange={(e) => setMax(e.target.value)}
                placeholder={`${t.common.to} (${currency})`}
                className="field tnum"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPicker("area")}
              className={cn("chip", selectedArea ? "chip-active" : "border-dashed text-muted")}
            >
              {selectedArea ? displayName(selectedArea, locale) : t.common.area}
            </button>
            <button
              type="button"
              onClick={() => setPicker("category")}
              className={cn("chip", selectedCategory ? "chip-active" : "border-dashed text-muted")}
            >
              {selectedCategory ? displayName(selectedCategory, locale) : t.common.category}
            </button>
            <button
              type="button"
              onClick={() => setPicker("account")}
              className={cn("chip", selectedAccount ? "chip-active" : "border-dashed text-muted")}
            >
              {selectedAccount ? displayName(selectedAccount, locale) : t.common.account}
            </button>
          </div>

          <div className="flex gap-2">
            <button type="button" onClick={clear} className="btn-ghost flex-1">
              {t.txn.clearFilters}
            </button>
            <button type="button" onClick={apply} className="btn-primary flex-1">
              {t.txn.applyFilters}
            </button>
          </div>
        </div>
      </Sheet>

      <OptionPicker
        open={picker === "area"}
        onClose={() => setPicker(null)}
        title={t.common.area}
        options={toOptions(data.areas)}
        selectedId={areaId}
        onSelect={setAreaId}
        allowNone
        noneLabel={t.common.all}
      />
      <OptionPicker
        open={picker === "category"}
        onClose={() => setPicker(null)}
        title={t.common.category}
        options={toOptions(data.categories)}
        selectedId={categoryId}
        onSelect={setCategoryId}
        allowNone
        noneLabel={t.common.all}
      />
      <OptionPicker
        open={picker === "account"}
        onClose={() => setPicker(null)}
        title={t.common.account}
        options={toOptions(data.accounts)}
        selectedId={accountId}
        onSelect={setAccountId}
        allowNone
        noneLabel={t.common.all}
      />
    </>
  );
}
