"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Pause } from "lucide-react";

import { CategoryTag, EntryTags } from "@/components/ui/entry-tags";
import { setPlanTags } from "@/app/actions/plans";
import { useI18n } from "@/lib/i18n/provider";
import { isRowClick } from "@/lib/click";
import { displayTitle } from "@/lib/display";
import { PlanEnd } from "./plan-end";
import { planEnd, planProgress } from "@/lib/installments";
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
  downPayment: number | null;
  category: { id: string; name: string; nameAr: string | null; icon: string; color: string } | null;
  account: { id: string; name: string; nameAr: string | null; shortName: string | null; icon: string; color: string } | null;
  area: { id: string; name: string; nameAr: string | null; color: string } | null;
  txType: string;
  occurrences: Array<{ id: string; status: string; plannedAmount: number; dueDate: string }>;
};

export function PlanCard({ plan }: { plan: PlanCardData }) {
  const { t, locale, money, date: formatDate } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const tag = (fields: Parameters<typeof setPlanTags>[1]) =>
    startTransition(async () => {
      await setPlanTags(plan.id, fields);
      router.refresh();
    });

  const progress = planProgress(plan.occurrences);
  const isInstallment = plan.kind === "installment";
  const isDone = plan.status === "completed" || plan.status === "cancelled";

  // The last date money actually moved — what "finished on" means for a plan
  // that has run its course.
  const finishedOn = isDone
    ? (plan.occurrences
        .filter((o) => o.status === "paid")
        .map((o) => o.dueDate)
        .sort()
        .at(-1) ?? null)
    : null;

  /*
   * A down payment is an occurrence of its own, so a 1-month plan with one has
   * two entries to pay. Counting them against `count` alone read "2 of 1 paid".
   */
  const payableCount = plan.count === null ? null : plan.count + (plan.downPayment ? 1 : 0);

  const subtitle = isInstallment
    ? payableCount
      ? t.plans.paidOf(progress.paidCount, payableCount)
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
    <div
      onClick={(event) => isRowClick(event) && router.push(`/plans/${plan.id}/edit`)}
      className={cn(
        "card flex cursor-pointer flex-col gap-1.5 px-3 py-2.5 transition hover:border-accent/40",
        isDone && "opacity-70 hover:opacity-100",
        pending && "opacity-60",
      )}
    >
      <div className="flex items-center gap-3">
        <CategoryTag
          category={plan.category}
          fallback={plan.account}
          kind={plan.txType === "income" ? "income" : "expense"}
          onPick={(categoryId) => tag({ categoryId })}
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-x-1.5 gap-y-1 flex-wrap">
            <Link
              href={`/plans/${plan.id}/edit`}
              className="min-w-0 max-w-full truncate font-medium hover:text-accent"
            >
              {displayTitle(plan, locale)}
            </Link>
            {plan.status === "paused" && <Pause className="size-3.5 shrink-0 text-warn" />}
            {plan.status === "completed" && (
              <CheckCircle2 className="size-3.5 shrink-0 text-income" />
            )}
            <EntryTags
              account={plan.account}
              area={plan.area}
              category={plan.category}
              kind={plan.txType === "income" ? "income" : "expense"}
              onCategory={(categoryId) => tag({ categoryId })}
              onAccount={(id) => id && tag({ accountId: id })}
              onArea={(areaId) => tag({ areaId })}
            />
          </div>
          <div className="truncate text-xs text-muted">
            {subtitle}
          </div>
        </div>

        <div className="shrink-0 text-end">
          <div className={cn("tnum font-semibold", plan.txType === "income" ? "text-income" : "text-expense")}>
            {money(plan.amount, { currency: plan.currency, showCurrency: false })}
          </div>
          {plan.amountMode === "variable" && (
            <div className="text-[10px] text-muted">{t.plans.estimated}</div>
          )}
        </div>
      </div>

      {isInstallment && !isDone && (
        <>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface2">
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${Math.round(progress.ratio * 100)}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-muted">
            <span>
              {progress.remainingCount === 0
                ? t.plans.fullyPaid
                : t.plans.remaining(money(progress.remainingAmount, { currency: plan.currency }))}
            </span>
            {!isDone && progress.nextDueDate && (
              <span>
                {t.plans.nextDue}: {formatDate(progress.nextDueDate, "short")}
              </span>
            )}
          </div>
        </>
      )}

      {!isDone && (
        <div className="flex items-center justify-between gap-3 text-xs text-muted">
          <PlanEnd end={planEnd(plan, plan.occurrences)} className="min-w-0" />
          {!isInstallment && progress.nextDueDate && (
            <span className="shrink-0">
              {t.plans.nextDue}: {formatDate(progress.nextDueDate, "short")}
            </span>
          )}
        </div>
      )}

      {isDone && finishedOn && (
        <div className="text-xs text-muted">
          {t.plans.finishedOn(formatDate(finishedOn, "medium"))}
        </div>
      )}
    </div>
  );
}
