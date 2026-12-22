import { BackLink } from "@/components/shell/back";
import { notFound } from "next/navigation";

import { OccurrenceList } from "@/components/plans/occurrence-list";
import { PlanActions } from "@/components/plans/plan-actions";
import { HistoryPanel } from "@/components/history/history-panel";
import { Columns } from "@/components/ui/columns";
import { columnWidths } from "@/lib/layout-prefs";
import { db } from "@/lib/db";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";
import { displayName, displayTitle } from "@/lib/display";
import { formatMoney } from "@/lib/money";
import { describeRule, parseDayList } from "@/lib/recurrence";
import { PlanEnd } from "@/components/plans/plan-end";
import { planEnd, planProgress } from "@/lib/installments";

export default async function PlanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, locale, workspace] = await Promise.all([params, getLocale(), getWorkspace()]);
  const t = getDictionary(locale);

  const plan = await db.plan.findFirst({
    where: { id, workspaceId: workspace.id },
    include: {
      category: { select: { id: true, name: true, nameAr: true, icon: true, color: true } },
      account: { select: { id: true, name: true, nameAr: true, shortName: true, icon: true, color: true } },
      area: { select: { id: true, name: true, nameAr: true, color: true } },
      occurrences: {
        orderBy: { dueDate: "asc" },
        select: {
          id: true, seq: true, dueDate: true, plannedAmount: true,
          status: true, isException: true,
          overrideAccountId: true, overrideAreaId: true, overrideCategoryId: true,
        },
      },
    },
  });

  if (!plan) notFound();

  const isInstallment = plan.kind === "installment";
  const progress = planProgress(plan.occurrences);
  const money = (minor: number) => formatMoney(minor, plan.currency, { locale });

  // A down payment is a payable entry of its own, so it belongs in the total.
  const payableCount = plan.count === null ? null : plan.count + (plan.downPayment ? 1 : 0);

  const schedule = isInstallment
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
    <main className="flex flex-col gap-4 pb-6">
      <header className="flex items-center gap-2">
        <BackLink fallback="/plans" />
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">
          {displayTitle(plan, locale)}
        </h1>
      </header>

      <Columns id="plan" from="lg" widths={await columnWidths("plan", [1, 1.4])} defaults={[1, 1.4]}>
      <div className="flex flex-col gap-4 lg:sticky lg:top-6">
      <section className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className={`tnum text-3xl font-semibold ${plan.txType === "income" ? "text-income" : "text-expense"}`}>{money(plan.amount)}</div>
          <span className="text-sm text-muted">
            {[displayName(plan.account, locale), displayName(plan.area, locale)].filter(Boolean).join(" · ")}
          </span>
        </div>
        <div className="mt-1 text-sm text-muted">{schedule}</div>
        {(plan.status === "active" || plan.status === "paused") && (
          <PlanEnd end={planEnd(plan, plan.occurrences)} className="mt-1 text-sm" />
        )}

        {isInstallment && (
          <>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface2">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${Math.round(progress.ratio * 100)}%` }}
              />
            </div>
            <div className="mt-2 flex justify-between text-sm">
              <span className="text-muted">{t.plans.remaining(money(progress.remainingAmount))}</span>
              <span className="tnum">{money(plan.totalAmount ?? 0)}</span>
            </div>
          </>
        )}

        {plan.amountMode === "variable" && (
          <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-xs text-warn">
            {t.plans.variableHint}
          </p>
        )}
      </section>

      <PlanActions
        planId={plan.id}
        status={plan.status}
        kind={plan.kind}
        remainingAmount={progress.remainingAmount}
        remainingCount={progress.remainingCount}
        currency={plan.currency}
      />

      <HistoryPanel entity="Plan" rowId={plan.id} />
      </div>

      <section>
        <h2 className="mb-2 px-1 font-semibold">{t.plans.schedule}</h2>
        <OccurrenceList
          occurrences={plan.occurrences}
          plan={{
            id: plan.id,
            title: plan.title,
            titleAr: plan.titleAr,
            kind: plan.kind,
            txType: plan.txType,
            currency: plan.currency,
            amountMode: plan.amountMode,
            count: plan.count,
            downPayment: plan.downPayment,
            category: plan.category,
            area: plan.area,
            account: plan.account,
          }}
        />
      </section>
      </Columns>
    </main>
  );
}
