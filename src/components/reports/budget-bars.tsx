"use client";

import { IconBadge } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n/provider";
import type { BudgetProgress } from "@/lib/reports";

/** Close enough to a limit to say so. */
const NEAR = 0.85;

/** Spent against each limit: green, amber once it's close, red once it's past. */
export function BudgetBars({ budgets, onPick }: { budgets: BudgetProgress[]; onPick?: (budget: BudgetProgress) => void }) {
  const { t, locale, money } = useI18n();

  return budgets.map((budget) => {
    const over = budget.remaining < 0;
    const near = !over && budget.ratio >= NEAR;
    const body = (
      <>
        <IconBadge name={budget.icon} color={budget.color} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="mb-1 flex items-baseline justify-between gap-2">
            <span className="truncate text-sm">{locale === "ar" && budget.labelAr ? budget.labelAr : budget.label}</span>
            <span className="tnum shrink-0 text-xs text-muted">
              {t.reports.spentOf(
                money(budget.spent, { showCurrency: false }),
                money(budget.amount, { showCurrency: false }),
              )}
            </span>
          </span>
          <span className="block h-1.5 overflow-hidden rounded-full bg-surface2">
            <span
              className={cn("block h-full rounded-full transition-all", over ? "bg-expense" : near ? "bg-warn" : "bg-income")}
              style={{ width: `${Math.min(100, Math.max(2, Math.round(budget.ratio * 100)))}%` }}
            />
          </span>
          <span className={cn("mt-1 block text-[11px]", over ? "text-expense" : near ? "text-warn" : "text-muted")}>
            {over ? t.reports.overBudget(money(-budget.remaining)) : t.reports.remainingBudget(money(budget.remaining))}
          </span>
        </span>
      </>
    );
    const className = "flex w-full items-center gap-3 text-start";
    return onPick ? (
      <button key={budget.id} type="button" onClick={() => onPick(budget)} className={className}>{body}</button>
    ) : (
      <div key={budget.id} className={className}>{body}</div>
    );
  });
}
