"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { saveCategoryLimits } from "@/app/actions/budgets";
import { usePickerData } from "@/components/quick-add/quick-add-provider";
import { IconBadge } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { displayName } from "@/lib/display";
import { useI18n } from "@/lib/i18n/provider";
import { parseAmount, toMajor } from "@/lib/money";
import type { BudgetProgress, CategorySpend } from "@/lib/reports";

/** Every category in one list: type a limit, Tab to the next, Enter saves the lot. */
export function LimitsSheet({
  budgets,
  spend,
  onClose,
}: {
  budgets: BudgetProgress[];
  /** Spent per category this month and last, families included in their parent. */
  spend: CategorySpend;
  onClose: () => void;
}) {
  const { t, locale, money, currency } = useI18n();
  const { categories } = usePickerData();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const saved = useMemo(
    () => new Map(budgets.flatMap((b) => (b.scope === "category" && b.categoryId ? [[b.categoryId, b.amount] as const] : []))),
    [budgets],
  );
  const [text, setText] = useState<Record<string, string>>(() =>
    Object.fromEntries([...saved].map(([id, amount]) => [id, String(toMajor(amount, currency))])),
  );

  const usable = categories.filter((category) => category.kind !== "income");
  const ids = new Set(usable.map((category) => category.id));
  const rows = usable
    .filter((category) => !category.parentId || !ids.has(category.parentId))
    .flatMap((parent) => [
      { category: parent, child: false },
      ...usable.filter((category) => category.parentId === parent.id).map((category) => ({ category, child: true })),
    ]);

  const save = () => {
    if (pending) return;
    const changes = rows.flatMap(({ category }) => {
      const amount = Math.max(0, parseAmount(text[category.id] ?? "", currency) ?? 0);
      return amount === (saved.get(category.id) ?? 0) ? [] : [{ categoryId: category.id, amount }];
    });
    if (changes.length === 0) return onClose();
    startTransition(async () => {
      const result = await saveCategoryLimits(changes);
      if (!result.ok) return setError(result.error);
      router.refresh();
      onClose();
    });
  };

  return (
    <Sheet open onClose={onClose} title={t.reports.limits} onConfirm={save} className="md:max-w-5xl">
      <div className="flex flex-col gap-3 p-4">
        <p className="text-xs text-muted">{t.reports.limitsHint}</p>
        <div className="gap-x-8 md:columns-2">
          {rows.map(({ category, child }) => {
            const past = spend[category.id];
            return (
              <label
                key={category.id}
                className="flex break-inside-avoid items-center gap-2 border-b border-line/50 py-1"
                style={child ? { paddingInlineStart: "1.25rem" } : undefined}
              >
                <IconBadge name={category.icon} color={category.color} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className={child ? "block truncate text-sm" : "block truncate text-sm font-semibold"}>
                    {displayName(category, locale)}
                  </span>
                  {past && (
                    <span className="tnum block truncate text-[11px] text-muted">
                      {t.reports.lastAndThis(money(past.last, { showCurrency: false }), money(past.now, { showCurrency: false }))}
                    </span>
                  )}
                </span>
                <input
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="–"
                  value={text[category.id] ?? ""}
                  onChange={(event) => setText({ ...text, [category.id]: event.target.value })}
                  onFocus={(event) => event.target.select()}
                  className="field tnum w-28 shrink-0 px-2 py-1.5 text-end"
                />
              </label>
            );
          })}
        </div>

        {error && <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>}
        <div className="sticky bottom-0 -mx-4 -mb-4 flex justify-end gap-2 border-t border-line bg-surface px-4 py-3">
          <button type="button" onClick={onClose} className="btn-ghost flex-1 md:flex-none">{t.common.cancel}</button>
          <button type="button" onClick={save} disabled={pending} className="btn-primary flex-1 md:flex-none">
            {pending ? t.common.saving : t.common.save}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
