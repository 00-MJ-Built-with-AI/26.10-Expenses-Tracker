"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";

import { OptionPicker, type Option } from "./option-picker";
import { Icon, IconBadge } from "./icon";
import { normalise } from "@/lib/search";
import { useI18n } from "@/lib/i18n/provider";
import { displayName, fullName } from "@/lib/display";
import { cn } from "@/lib/cn";
import type { PickerData } from "@/lib/queries";

type Field = {
  value: string | null;
  onChange: (id: string | null) => void;
};

/**
 * Category | Paid from | Area.
 *
 * On a computer every choice is on screen and takes one click. On a phone
 * there's no room for that, so the same three fields collapse to chips that
 * each open a picker. Leave a field out and its column goes away.
 */
export function EntryPickers({
  data,
  kind,
  category,
  account,
  toAccount,
  area,
}: {
  data: PickerData;
  /** Decides which categories are offered. */
  kind: "expense" | "income";
  category?: Field;
  /** `title` replaces "Paid from" where nothing is being paid. */
  account: Field & { title?: string };
  toAccount?: Field;
  area?: Field;
}) {
  const { t, locale } = useI18n();
  const [picker, setPicker] = useState<"category" | "account" | "toAccount" | "area" | null>(null);
  const [query, setQuery] = useState("");

  const categoryOptions: Option[] = useMemo(() => {
    const byId = new Map(data.categories.map((c) => [c.id, c]));
    const parents = new Set(data.categories.map((c) => c.parentId));
    return data.categories
      .filter((c) => c.kind === kind || c.kind === "both")
      // A group that only exists to hold others isn't itself a choice.
      .filter((c) => !parents.has(c.id))
      .map((c) => ({
        id: c.id,
        label: displayName(c, locale),
        icon: c.icon,
        color: c.color,
        group: c.parentId ? displayName(byId.get(c.parentId), locale) : null,
      }));
  }, [data.categories, kind, locale]);

  const accountOptions: Option[] = data.accounts.map((a) => ({
    id: a.id,
    label: displayName(a, locale),
    icon: a.icon,
    color: a.color,
    hint: a.shortName ? fullName(a, locale) : null,
  }));
  const areaOptions: Option[] = data.areas.map((a) => ({
    id: a.id,
    label: displayName(a, locale),
    icon: a.icon,
    color: a.color,
  }));

  const needle = normalise(query);
  const shown = needle
    ? categoryOptions.filter((o) => normalise(`${o.label} ${o.group ?? ""}`).includes(needle))
    : categoryOptions;

  const fields = [
    category && { id: "category" as const, title: t.common.category, options: categoryOptions, optional: true, ...category },
    {
      id: "account" as const,
      title: toAccount ? t.txn.fromAccount : t.quickAdd.payment,
      options: accountOptions,
      optional: false,
      ...account,
    },
    toAccount && {
      id: "toAccount" as const,
      title: t.txn.toAccount,
      options: accountOptions.filter((o) => o.id !== account.value),
      optional: false,
      ...toAccount,
    },
    area && { id: "area" as const, title: t.common.area, options: areaOptions, optional: true, ...area },
  ].filter((field) => !!field);

  return (
    <>
      <div className="flex flex-wrap gap-2 md:hidden">
        {fields.map((field) => {
          const selected = field.options.find((o) => o.id === field.value);
          return (
            <button
              key={field.id}
              type="button"
              onClick={() => setPicker(field.id)}
              className={cn("chip", selected ? "chip-active" : "border-dashed text-muted")}
            >
              {selected && (
                <IconBadge name={selected.icon} color={selected.color} size="sm" className="-ms-2 size-6" />
              )}
              <span className="max-w-[10rem] truncate">{selected?.label ?? field.title}</span>
            </button>
          );
        })}
      </div>

      <div
        className={cn(
          "hidden gap-5 md:grid",
          fields.length === 3 && category
            ? "md:grid-cols-[1.7fr_1fr_1fr]"
            : fields.length === 3
              ? "md:grid-cols-3"
              : fields.length === 2
                ? "md:grid-cols-2"
                : "md:grid-cols-1",
        )}
      >
        {fields.map((field) => {
          const isCategory = field.id === "category";
          const options = isCategory ? shown : field.options;
          // Tapping the chosen one again clears it, where nothing is allowed.
          const toggle = (id: string) =>
            field.onChange(field.optional && field.value === id ? null : id);

          return (
            <div key={field.id} className="min-w-0">
              <div className="mb-2 flex items-center gap-3">
                <span className="label mb-0 shrink-0">{field.title}</span>
                {isCategory && (
                  <span className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
                    <input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      onKeyDown={(event) => {
                        // Here Enter means "that one", not "save the entry" —
                        // but only while there's a search to act on.
                        if (event.key === "Enter" && needle && shown.length > 0) {
                          event.preventDefault();
                          event.stopPropagation();
                          field.onChange(shown[0].id);
                          setQuery("");
                        }
                        if (event.key === "Escape" && query) {
                          event.stopPropagation();
                          setQuery("");
                        }
                      }}
                      placeholder={t.quickAdd.searchCategory}
                      aria-label={t.quickAdd.searchCategory}
                      className="w-full rounded-lg border border-line bg-surface2 py-1 pe-2 ps-7 text-xs outline-none focus:border-accent"
                    />
                  </span>
                )}
              </div>

              <div
                role="group"
                aria-label={field.title}
                className={cn("flex flex-wrap gap-1.5", isCategory && "max-h-72 overflow-y-auto pe-1")}
              >
                {options.map((option) => {
                  const active = option.id === field.value;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={active}
                      title={option.group ?? option.hint ?? undefined}
                      onClick={() => toggle(option.id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm transition",
                        active
                          ? "border-accent bg-accent font-medium text-white"
                          : "border-line bg-surface2 text-ink hover:border-accent/60",
                      )}
                    >
                      <span style={active ? undefined : { color: option.color ?? undefined }}>
                        <Icon name={option.icon} className="size-3.5" />
                      </span>
                      {option.label}
                    </button>
                  );
                })}
                {options.length === 0 && <span className="py-1 text-sm text-muted">{t.common.noMatches}</span>}
              </div>
            </div>
          );
        })}
      </div>

      {fields.map((field) => (
        <OptionPicker
          key={field.id}
          open={picker === field.id}
          onClose={() => setPicker(null)}
          title={field.title}
          options={field.options}
          selectedId={field.value}
          onSelect={field.onChange}
          allowNone={field.optional}
          noneLabel={t.common.none}
        />
      ))}
    </>
  );
}
