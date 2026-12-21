import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { BackLink } from "@/components/shell/back";
import { notFound } from "next/navigation";

import { PlanForm } from "@/components/plans/plan-form";
import { db } from "@/lib/db";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";
import { getPickerData } from "@/lib/queries";
import { parseDayList } from "@/lib/recurrence";
import { displayTitle } from "@/lib/display";

/**
 * A full page rather than a sheet: the schedule controls (frequency, day grid,
 * end condition, installment calculator) make this far too tall for a dialog
 * on a phone.
 */
export default async function EditPlanPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, locale, workspace] = await Promise.all([params, getLocale(), getWorkspace()]);
  const t = getDictionary(locale);

  const plan = await db.plan.findFirst({
    where: { id, workspaceId: workspace.id },
    include: {
      // Payments already recorded decide whether the reschedule warning shows.
      _count: { select: { occurrences: { where: { status: "paid" } } } },
    },
  });
  if (!plan) notFound();

  const data = await getPickerData(workspace.id);

  return (
    <main className="flex flex-col gap-4">
      <header className="flex items-center gap-2">
        <BackLink fallback="/plans" />
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold">{t.plans.editPlan}</h1>
          <p className="truncate text-xs text-muted">{displayTitle(plan, locale)}</p>
        </div>
        <Link href={`/plans/${plan.id}`} className="btn-ghost ms-auto shrink-0 px-3 py-2 text-sm">
          <CalendarClock className="size-4" />
          {t.plans.schedulePage}
        </Link>
      </header>

      <PlanForm
        data={data}
        plan={{
          id: plan.id,
          kind: plan.kind,
          title: plan.title,
          titleAr: plan.titleAr,
          amount: plan.amount,
          amountMode: plan.amountMode,
          isSubscription: plan.isSubscription,
          txType: plan.txType,
          currency: plan.currency,
          accountId: plan.accountId,
          areaId: plan.areaId,
          categoryId: plan.categoryId,
          note: plan.note,
          freq: plan.freq,
          interval: plan.interval,
          byMonthDays: parseDayList(plan.byMonthDays),
          byWeekdays: parseDayList(plan.byWeekdays),
          startDate: plan.startDate,
          endDate: plan.endDate,
          count: plan.count,
          totalAmount: plan.totalAmount,
          downPayment: plan.downPayment,
          paidCount: plan._count.occurrences,
        }}
      />
    </main>
  );
}
