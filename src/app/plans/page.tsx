import Link from "next/link";
import { Plus } from "lucide-react";

import { DueList } from "@/components/due/due-list";
import { PlanCard } from "@/components/plans/plan-card";
import { db } from "@/lib/db";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";
import { getDueOccurrences, horizonForCycles } from "@/lib/queries";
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
      where: { workspaceId: workspace.id, status: { in: ["active", "paused"] } },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      include: {
        category: { select: { name: true, nameAr: true, icon: true, color: true } },
        account: { select: { name: true, nameAr: true, icon: true, color: true } },
        area: { select: { name: true, nameAr: true, color: true } },
        occurrences: {
          select: { id: true, status: true, plannedAmount: true, dueDate: true },
        },
      },
    }),
  ]);

  const recurring = plans.filter((plan) => plan.kind === "recurring");
  const installments = plans.filter((plan) => plan.kind === "installment");

  return (
    <main className="flex flex-col gap-6 pb-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t.plans.title}</h1>
        <Link href="/plans/new" className="btn-primary px-3 py-2 text-sm">
          <Plus className="size-4" />
          {t.common.add}
        </Link>
      </header>

      {due.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 font-semibold">{t.due.title}</h2>
          <DueList occurrences={due} />
        </section>
      )}

      {plans.length === 0 && (
        <div className="rounded-2xl border border-dashed border-line px-4 py-12 text-center">
          <p className="font-medium">{t.plans.noPlans}</p>
          <p className="mt-1 text-sm text-muted">{t.plans.noPlansBody}</p>
          <Link href="/plans/new" className="btn-primary mt-4">
            {t.plans.newRecurring}
          </Link>
        </div>
      )}

      {recurring.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 font-semibold">{t.plans.recurring}</h2>
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {recurring.map((plan) => (
              <PlanCard key={plan.id} plan={plan} />
            ))}
          </div>
        </section>
      )}

      {installments.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 font-semibold">{t.plans.installments}</h2>
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {installments.map((plan) => (
              <PlanCard key={plan.id} plan={plan} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
