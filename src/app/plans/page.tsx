import Link from "next/link";
import { Plus } from "lucide-react";

import { UpcomingList } from "@/components/transactions/upcoming-list";
import { Columns } from "@/components/ui/columns";
import { columnWidths } from "@/lib/layout-prefs";
import { PlanCard } from "@/components/plans/plan-card";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { db } from "@/lib/db";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";
import { getDueOccurrences, horizonForCycles } from "@/lib/queries";
import { occurrencesPerYear, parseDayList } from "@/lib/recurrence";
import { planProgress } from "@/lib/installments";
import { formatMoney } from "@/lib/money";
import { ensureHorizon } from "@/lib/plans/service";

export default async function PlansPage() {
  const [locale, workspace] = await Promise.all([getLocale(), getWorkspace()]);
  const t = getDictionary(locale);

  // Open-ended plans only keep a rolling window of occurrence rows; top it up
  // whenever this screen is opened so the schedule never runs dry.
  await ensureHorizon(workspace.id, workspace.horizonMonths);

  const [due, plans] = await Promise.all([
    getDueOccurrences(workspace.id, horizonForCycles(workspace.monthStartDay, 3)),
    db.plan.findMany({
      where: { workspaceId: workspace.id },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      include: {
        category: { select: { id: true, name: true, nameAr: true, icon: true, color: true } },
        account: { select: { id: true, name: true, nameAr: true, shortName: true, icon: true, color: true } },
        area: { select: { id: true, name: true, nameAr: true, color: true } },
        occurrences: {
          select: { id: true, status: true, plannedAmount: true, dueDate: true },
        },
      },
    }),
  ]);

  const isLive = (status: string) => status === "active" || status === "paused";

  // Whichever is due next comes first.
  const next = (plan: (typeof plans)[number]) => planProgress(plan.occurrences).nextDueDate ?? "9999";
  const live = plans.filter((plan) => isLive(plan.status)).sort((a, b) => next(a).localeCompare(next(b)));
  // Subscriptions are recurring plans flagged as such, so they come out of the
  // same list — and must come out of it, or they'd appear twice.
  const subscriptions = live.filter((plan) => plan.kind === "recurring" && plan.isSubscription);
  const recurring = live.filter((plan) => plan.kind === "recurring" && !plan.isSubscription);
  const installments = live.filter((plan) => plan.kind === "installment");

  /*
   * What a set of plans costs, as one number. Each amount is taken to a yearly
   * figure through its own cadence, so a monthly bill and an annual renewal can
   * be added together, then divided back down for the monthly view.
   */
  const yearly = (set: typeof plans) =>
    set.reduce((sum, plan) => {
      const perYear = occurrencesPerYear({
        freq: plan.freq as "monthly",
        interval: plan.interval,
        byMonthDays: parseDayList(plan.byMonthDays),
      });
      const total = plan.status === "active" ? Math.round(plan.amount * perYear) : 0;
      // Money coming in offsets the cost instead of adding to it.
      return sum + (plan.txType === "income" ? -total : total);
    }, 0);

  const installmentsLeft = installments.reduce(
    (sum, plan) => sum + planProgress(plan.occurrences).remainingAmount,
    0,
  );

  const money = (minor: number) => formatMoney(minor, workspace.currency, { locale });

  // Finished last, newest first — the one you just paid off is the one you're
  // most likely to be looking for.
  const finished = plans
    .filter((plan) => !isLive(plan.status))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return (
    <main className="flex flex-col gap-6 pb-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t.plans.title}</h1>
        <Link href="/plans/new" className="btn-primary px-3 py-2 text-sm">
          <Plus className="size-4" />
          {t.common.add}
        </Link>
      </header>

      {live.length === 0 && finished.length === 0 && (
        <div className="rounded-2xl border border-dashed border-line px-4 py-12 text-center">
          <p className="font-medium">{t.plans.noPlans}</p>
          <p className="mt-1 text-sm text-muted">{t.plans.noPlansBody}</p>
          <Link href="/plans/new" className="btn-primary mt-4">
            {t.plans.newRecurring}
          </Link>
        </div>
      )}

      {/* In reading order on a phone: due, recurring, subscriptions,
          installments, completed. A wide screen gives each group its column. */}
      <Columns id="plans" widths={await columnWidths("plans", [1.15, 1, 1])} defaults={[1.15, 1, 1]}>
        {due.length > 0 && (
          <section>
            <GroupTitle title={t.due.title} meta={money(due.reduce((sum, item) => sum + (item.plan.txType === "income" ? 0 : item.plannedAmount), 0))} />
            <UpcomingList occurrences={due} initial={25} />
          </section>
        )}

          <div className="flex flex-col gap-6">
            {recurring.length > 0 && (
              <section>
                <GroupTitle title={t.plans.recurring} meta={t.plans.perMonth(money(Math.round(yearly(recurring) / 12)))} />
                <Cards plans={recurring} />
              </section>
            )}
            {subscriptions.length > 0 && (
              <section>
                <GroupTitle
                  title={t.plans.subscriptions}
                  meta={`${t.plans.perMonth(money(Math.round(yearly(subscriptions) / 12)))} · ${t.plans.perYear(money(yearly(subscriptions)))}`}
                />
                <Cards plans={subscriptions} />
              </section>
            )}
          </div>

          <div className="flex flex-col gap-6">
            {installments.length > 0 && (
              <section>
                <GroupTitle title={t.plans.installments} meta={t.plans.remaining(money(installmentsLeft))} />
                <Cards plans={installments} />
              </section>
            )}
            {finished.length > 0 && (
              <CollapsibleSection title={t.plans.completed} meta={t.plans.completedCount(finished.length)}>
                <Cards plans={finished} />
              </CollapsibleSection>
            )}
          </div>
      </Columns>
    </main>
  );
}

function GroupTitle({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 px-1">
      <h2 className="font-semibold">{title}</h2>
      {meta && <span className="tnum text-xs text-muted">{meta}</span>}
    </div>
  );
}

function Cards({ plans }: { plans: Array<React.ComponentProps<typeof PlanCard>["plan"]> }) {
  return (
    <div className="flex flex-col gap-2">
      {plans.map((plan) => (
        <PlanCard key={plan.id} plan={plan} />
      ))}
    </div>
  );
}
