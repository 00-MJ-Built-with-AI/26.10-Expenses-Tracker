"use client";

import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { CheckCheck, CornerDownLeft } from "lucide-react";

import { setCategory } from "@/app/actions/transactions";
import { usePickerData } from "@/components/quick-add/quick-add-provider";
import { BackLink } from "@/components/shell/back";
import { Icon } from "@/components/ui/icon";
import type { EntryGroup } from "@/lib/categorise-group";
import { cn } from "@/lib/cn";
import { displayName } from "@/lib/display";
import { useI18n } from "@/lib/i18n/provider";

/**
 * Physical keys, not letters: Q is the same key when the keyboard is set to
 * Arabic, and the letter printed on it hasn't moved.
 */
const KEYS = [..."1234567890QWERTYUIOPASDFGHJKLZXCVBNM"].map((label) => ({
  label,
  code: /\d/.test(label) ? `Digit${label}` : `Key${label}`,
}));

type Category = ReturnType<typeof usePickerData>["categories"][number];

/** Entries on one side, every category on the other: one press each, then the next. */
export function CategoryFiller({ groups }: { groups: EntryGroup[] }) {
  const { t, locale, money, date: formatDate } = useI18n();
  const { categories } = usePickerData();
  const [, startTransition] = useTransition();
  const [left, remove] = useOptimistic(groups, (now, key: string) => now.filter((group) => group.key !== key));
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const row = useRef<HTMLButtonElement>(null);

  const at = Math.min(index, Math.max(0, left.length - 1));
  const current = left[at] as EntryGroup | undefined;
  const type = current?.type ?? "expense";

  // Each family on its own line, keys handed out in the order they're shown.
  const families = useMemo(() => {
    const usable = categories.filter((category) => category.kind === type || category.kind === "both");
    const ids = new Set(usable.map((category) => category.id));
    let next = 0;
    return usable
      .filter((category) => !category.parentId || !ids.has(category.parentId))
      .map((parent) =>
        [parent, ...usable.filter((category) => category.parentId === parent.id)].map((category) => ({
          category,
          key: KEYS[next++] as (typeof KEYS)[number] | undefined,
        })),
      );
  }, [categories, type]);
  const suggested = categories.find((category) => category.id === current?.suggestion);

  const pick = (category: Category) => {
    if (!current) return;
    const { key, ids } = current;
    setIndex(at);
    setError(null);
    startTransition(async () => {
      remove(key);
      const result = await setCategory(ids, category.id).catch(() => ({ ok: false as const, error: t.categorise.failed }));
      if (!result.ok) setError(result.error);
    });
  };

  // Always the newest picture of the screen, without listening again each time.
  const press = useRef<(event: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    press.current = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || !current) return;
      const target = event.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || document.querySelector('[role="dialog"]')) return;

      if (event.code === "ArrowDown" || event.code === "Space") setIndex(Math.min(at + 1, left.length - 1));
      else if (event.code === "ArrowUp") setIndex(Math.max(at - 1, 0));
      else if (event.repeat) return;
      else if (event.code === "Enter" && suggested) pick(suggested);
      else {
        const hit = families.flat().find(({ key }) => key?.code === event.code);
        if (!hit) return;
        pick(hit.category);
      }
      event.preventDefault();
    };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => press.current(event);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    row.current?.scrollIntoView({ block: "nearest" });
  }, [current?.key]);

  const entries = left.reduce((sum, group) => sum + group.ids.length, 0);
  const title = (group: EntryGroup) => (locale === "ar" && group.titleAr) || group.title || group.note || t.categorise.noName;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-center gap-3">
        <BackLink fallback="/transactions" />
        <div>
          <h1 className="text-xl font-semibold">{t.categorise.title}</h1>
          <p className="text-xs text-muted">{left.length ? t.categorise.hint : t.categorise.doneBody}</p>
        </div>
        {left.length > 0 && <span className="tnum ms-auto text-sm text-muted">{t.categorise.left(entries)}</span>}
      </header>

      {error && <p role="alert" className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>}

      {!current ? (
        <div className="card flex flex-col items-center gap-2 px-4 py-16 text-center">
          <CheckCheck className="size-8 text-income" />
          <p className="font-semibold">{t.categorise.done}</p>
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <section className="card order-1 p-3 lg:sticky lg:top-6 lg:order-2">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 border-b border-line pb-3">
              <h2 className="min-w-0 truncate text-lg font-semibold">{title(current)}</h2>
              <span className={cn("tnum text-lg font-semibold", type === "income" ? "text-income" : "text-expense")}>
                {money(current.total)}
              </span>
              <p className="w-full text-xs text-muted">
                {current.ids.length > 1 ? t.categorise.sets(current.ids.length) : formatDate(current.to, "long")}
              </p>
            </div>

            {suggested && (
              <button type="button" onClick={() => pick(suggested)} className="btn-primary mb-3 w-full py-2 text-sm">
                <Icon name={suggested.icon} className="size-4" />
                {t.categorise.same(displayName(suggested, locale))}
                <CornerDownLeft className="size-4 opacity-70" />
              </button>
            )}

            <div className="flex flex-col gap-1.5">
              {families.map((family) => (
                <div key={family[0].category.id} className="flex flex-wrap gap-1.5">
                  {family.map(({ category, key }, i) => (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() => pick(category)}
                      style={{ borderColor: `color-mix(in srgb, ${category.color} 45%, transparent)` }}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg border bg-surface2 px-2 py-1.5 text-sm transition hover:brightness-125",
                        i === 0 && "font-semibold",
                      )}
                    >
                      <span style={{ color: category.color }}><Icon name={category.icon} /></span>
                      {displayName(category, locale)}
                      {key && (
                        <kbd className="hidden rounded border border-line bg-surface px-1.5 font-sans text-[11px] font-medium text-muted lg:inline">
                          {key.label}
                        </kbd>
                      )}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <p className="mt-3 hidden border-t border-line pt-2 text-xs text-muted lg:block">{t.categorise.keys}</p>
          </section>

          <ul className="card order-2 flex flex-col gap-0.5 p-1.5 lg:order-1">
            {left.map((group, i) => (
              <li key={group.key}>
                <button
                  ref={i === at ? row : undefined}
                  type="button"
                  aria-current={i === at}
                  onClick={(event) => {
                    setIndex(i);
                    // Or the next Enter would press this row instead of accepting.
                    event.currentTarget.blur();
                  }}
                  className={cn(
                    "flex w-full scroll-my-6 items-center gap-3 rounded-lg px-3 py-1.5 text-start text-sm transition",
                    i === at ? "bg-accent-soft ring-1 ring-inset ring-accent" : "hover:bg-surface2",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-1.5">
                      <span className="truncate">{title(group)}</span>
                      {group.ids.length > 1 && <span className="tnum shrink-0 text-xs text-accent">×{group.ids.length}</span>}
                    </span>
                    <span className="block truncate text-[11px] text-muted">
                      {[
                        group.from === group.to
                          ? formatDate(group.to, "medium")
                          : `${formatDate(group.from, "medium")} – ${formatDate(group.to, "medium")}`,
                        displayName(group.account, locale),
                        group.area && displayName(group.area, locale),
                      ].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className={cn("tnum shrink-0 font-medium", group.type === "income" ? "text-income" : "text-expense")}>
                    {money(group.type === "income" ? group.total : -group.total, { showCurrency: false, signed: true })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
