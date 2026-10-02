import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { OccurrenceList } from "@/components/plans/occurrence-list";
import { PlanActions } from "@/components/plans/plan-actions";
import { db } from "@/lib/db";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";
import { displayTitle } from "@/lib/display";
import { formatMoney } from "@/lib/money";
import { describeRule, parseDayList } from "@/lib/recurrence";
import { planProgress } from "@/lib/installments";

export default async function PlanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, locale, workspace] = await Promise.all([params, getLocale(), getWorkspace()]);
  const t = getDictionary(locale);

  const plan = await db.plan.findFirst({
    where: { id, workspaceId: workspace.id },
    include: {
      category: { select: { name: true, nameAr: true, icon: true, color: true } },
      account: { select: { name: true, nameAr: true, icon: true, color: true } },
      area: { select: { name: true, nameAr: true, color: true } },
      occurrences: {
        orderBy: { dueDate: "asc" },
        select: {
          id: true, seq: true, dueDate: true, plannedAmount: true,
          status: true, isException: true,
        },
      },
    },
  });

  if (!plan) notFound();

  const isInstallment = plan.kind === "installment";
  const progress = planProgress(plan.occurrences);
  const money = (minor: number) => formatMoney(minor, plan.currency, { locale });

  const schedule = isInstallment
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
    <main className="flex flex-col gap-5 pb-6 lg:max-w-3xl">
      <header className="flex items-center gap-2">
        <Link href="/plans" className="rounded-lg p-2 text-muted transition active:bg-surface2">
          <ChevronLeft className="size-5 flip-rtl" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">
          {displayTitle(plan, locale)}
        </h1>
      </header>

      <section className="card p-4">
        <div className="tnum text-3xl font-semibold">{money(plan.amount)}</div>
        <div className="mt-1 text-sm text-muted">{schedule}</div>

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
    </main>
  );
}
