"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { IconBadge } from "@/components/ui/icon";
import { OptionPicker, type Option } from "@/components/ui/option-picker";
import { usePickerData } from "@/components/quick-add/quick-add-provider";
import { removeBudget, saveBudget } from "@/app/actions/budgets";
import { useI18n } from "@/lib/i18n/provider";
import { displayName } from "@/lib/display";
import { parseAmount, toMajor } from "@/lib/money";
import { cn } from "@/lib/cn";
import type { BudgetProgress } from "@/lib/reports";
import type { BudgetScope } from "@/lib/enums";

export function BudgetManager({ budgets }: { budgets: BudgetProgress[] }) {
  const { t, locale, money } = useI18n();
  const [editing, setEditing] = useState<BudgetProgress | "new" | null>(null);

  return (
    <>
      <section>
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="font-semibold">{t.reports.budgets}</h2>
          <button
            type="button"
            onClick={() => setEditing("new")}
            className="flex items-center gap-1 text-xs text-accent"
          >
            <Plus className="size-4" />
            {t.reports.newBudget}
          </button>
        </div>

        {budgets.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
            {t.reports.noBudgets}
          </p>
        ) : (
          <div className="card flex flex-col gap-3 p-3">
            {budgets.map((budget) => {
              const over = budget.remaining < 0;
              const percent = Math.min(100, Math.round(budget.ratio * 100));

              return (
                <button
                  key={budget.id}
                  type="button"
                  onClick={() => setEditing(budget)}
                  className="flex items-center gap-3 text-start"
                >
                  <IconBadge name={budget.icon} color={budget.color} size="sm" />

                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm">
                        {locale === "ar" && budget.labelAr ? budget.labelAr : budget.label}
                      </span>
                      <span className="tnum shrink-0 text-xs text-muted">
                        {t.reports.spentOf(
                          money(budget.spent, { showCurrency: false }),
                          money(budget.amount, { showCurrency: false }),
                        )}
                      </span>
                    </div>

                    <div className="h-1.5 overflow-hidden rounded-full bg-surface2">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          over ? "bg-expense" : budget.ratio > 0.85 ? "bg-warn" : "bg-income",
                        )}
                        style={{ width: `${Math.max(2, percent)}%` }}
                      />
                    </div>

                    <div className={cn("mt-1 text-[11px]", over ? "text-expense" : "text-muted")}>
                      {over
                        ? t.reports.overBudget(money(Math.abs(budget.remaining)))
                        : t.reports.remainingBudget(money(budget.remaining))}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {editing && (
        <BudgetEditor
          key={editing === "new" ? "new" : editing.id}
          budget={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function BudgetEditor({
  budget,
  onClose,
}: {
  budget: BudgetProgress | null;
  onClose: () => void;
}) {
  const { t, locale, currency } = useI18n();
  const data = usePickerData();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState<"category" | "area" | null>(null);

  const [scope, setScope] = useState<BudgetScope>((budget?.scope as BudgetScope) ?? "category");
  const [amount, setAmount] = useState(budget ? String(toMajor(budget.amount, currency)) : "");
  const [categoryId, setCategoryId] = useState<string | null>(budget?.categoryId ?? null);
  const [areaId, setAreaId] = useState<string | null>(budget?.areaId ?? null);

  const categoryOptions: Option[] = data.categories
    .filter((category) => category.kind !== "income")
    .map((category) => ({
      id: category.id,
      label: displayName(category, locale),
      icon: category.icon,
      color: category.color,
    }));
  const areaOptions: Option[] = data.areas.map((area) => ({
    id: area.id,
    label: displayName(area, locale),
    icon: area.icon,
    color: area.color,
  }));

  const selectedCategory = data.categories.find((c) => c.id === categoryId) ?? null;
  const selectedArea = data.areas.find((a) => a.id === areaId) ?? null;

  const scopes: Array<[BudgetScope, string]> = [
    ["category", t.reports.scopeCategory],
    ["area", t.reports.scopeArea],
    ["total", t.reports.scopeTotal],
  ];

  const save = () => {
    if (pending) return;
    setError(null);
    const minor = parseAmount(amount, currency) ?? 0;
    if (minor <= 0) {
      setError(t.txn.amountRequired);
      return;
    }

    startTransition(async () => {
      const result = await saveBudget(budget?.id ?? null, {
        scope,
        categoryId: scope === "category" ? categoryId : null,
        areaId: scope === "area" ? areaId : null,
        amount: minor,
        period: "monthly",
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  };

  return (
    <>
      <Sheet
        open={picker === null}
        onClose={onClose}
        title={budget ? t.reports.editBudget : t.reports.newBudget}
        onConfirm={save}
        action={
          budget ? (
            <button
              type="button"
              aria-label={t.common.delete}
              onClick={() =>
                startTransition(async () => {
                  await removeBudget(budget.id);
                  router.refresh();
                  onClose();
                })
              }
              className="rounded-lg p-2 text-expense transition active:bg-surface2"
            >
              <Trash2 className="size-5" />
            </button>
          ) : null
        }
      >
        <div className="flex flex-col gap-4 p-4">
          <div>
            <span className="label">{t.reports.budgetScope}</span>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface2 p-1">
              {scopes.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setScope(value)}
                  className={cn(
                    "rounded-lg py-1.5 text-xs font-medium transition",
                    scope === value ? "bg-accent text-white" : "text-muted",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {scope === "category" && (
            <button
              type="button"
              onClick={() => setPicker("category")}
              className={cn("chip", selectedCategory ? "chip-active" : "border-dashed text-muted")}
            >
              {selectedCategory ? displayName(selectedCategory, locale) : t.quickAdd.pickCategory}
            </button>
          )}

          {scope === "area" && (
            <button
              type="button"
              onClick={() => setPicker("area")}
              className={cn("chip", selectedArea ? "chip-active" : "border-dashed text-muted")}
            >
              {selectedArea ? displayName(selectedArea, locale) : t.quickAdd.pickArea}
            </button>
          )}

          <div>
            <label className="label" htmlFor="budget-amount">
              {t.common.amount}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="budget-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                className="field tnum text-2xl font-semibold"
              />
              <span className="text-sm text-muted">{currency}</span>
            </div>
          </div>

          {error && (
            <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>
          )}

          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="btn-ghost flex-1">
              {t.common.cancel}
            </button>
            <button type="button" onClick={save} disabled={pending} className="btn-primary flex-1">
              {pending ? t.common.saving : t.common.save}
            </button>
          </div>
        </div>
      </Sheet>

      <OptionPicker
        open={picker === "category"}
        onClose={() => setPicker(null)}
        title={t.common.category}
        options={categoryOptions}
        selectedId={categoryId}
        onSelect={setCategoryId}
      />
      <OptionPicker
        open={picker === "area"}
        onClose={() => setPicker(null)}
        title={t.common.area}
        options={areaOptions}
        selectedId={areaId}
        onSelect={setAreaId}
      />
    </>
  );
}
