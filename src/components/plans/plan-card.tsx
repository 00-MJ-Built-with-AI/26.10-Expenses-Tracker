"use client";

import Link from "next/link";
import { Pause } from "lucide-react";

import { IconBadge } from "@/components/ui/icon";
import { useI18n } from "@/lib/i18n/provider";
import { displayTitle } from "@/lib/display";
import { planProgress } from "@/lib/installments";
import { parseDayList, describeRule } from "@/lib/recurrence";
import { cn } from "@/lib/cn";

type PlanCardData = {
  id: string;
  kind: string;
  title: string;
  titleAr: string | null;
  amount: number;
  amountMode: string;
  currency: string;
  status: string;
  freq: string;
  interval: number;
  byMonthDays: string | null;
  byWeekdays: string | null;
  startDate: string;
  endDate: string | null;
  count: number | null;
  category: { name: string; nameAr: string | null; icon: string; color: string } | null;
  account: { name: string; nameAr: string | null; icon: string; color: string } | null;
  occurrences: Array<{ id: string; status: string; plannedAmount: number; dueDate: string }>;
};

export function PlanCard({ plan }: { plan: PlanCardData }) {
  const { t, locale, money, date: formatDate } = useI18n();
  const progress = planProgress(plan.occurrences);
  const isInstallment = plan.kind === "installment";

  const subtitle = isInstallment
    ? plan.count
      ? t.plans.paidOf(progress.paidCount, plan.count)
      : ""
    : describeRule(
        {
          freq: plan.freq as "monthly",
          interval: plan.interval,
          byMonthDays: parseDayList(plan.byMonthDays),
          byWeekdays: parseDayList(plan.byWeekdays),
          startDate: plan.startDate,
          endDate: plan.endDate,
          count: plan.count,
        },
        locale,
      );

  return (
    <Link href={`/plans/${plan.id}`} className="card flex flex-col gap-2 p-3 transition active:scale-[0.99]">
      <div className="flex items-center gap-3">
        <IconBadge
          name={plan.category?.icon ?? plan.account?.icon}
          color={plan.category?.color ?? plan.account?.color}
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate font-medium">{displayTitle(plan, locale)}</span>
            {plan.status === "paused" && <Pause className="size-3.5 shrink-0 text-warn" />}
          </div>
          <div className="truncate text-xs text-muted">{subtitle}</div>
        </div>

        <div className="shrink-0 text-end">
          <div className="tnum font-semibold">
            {money(plan.amount, { currency: plan.currency, showCurrency: false })}
          </div>
          {plan.amountMode === "variable" && (
            <div className="text-[10px] text-muted">{t.plans.estimated}</div>
          )}
        </div>
      </div>

      {isInstallment && (
        <>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface2">
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${Math.round(progress.ratio * 100)}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-muted">
            <span>{t.plans.remaining(money(progress.remainingAmount, { currency: plan.currency }))}</span>
            {progress.nextDueDate && <span>{formatDate(progress.nextDueDate, "short")}</span>}
          </div>
        </>
      )}

      {!isInstallment && progress.nextDueDate && (
        <div className={cn("text-xs text-muted")}>
          {t.plans.nextDue}: {formatDate(progress.nextDueDate, "medium")}
        </div>
      )}
    </Link>
  );
}
