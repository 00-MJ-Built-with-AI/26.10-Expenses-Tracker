import { BackLink } from "@/components/shell/back";

import { PlanForm } from "@/components/plans/plan-form";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";
import { getPickerData } from "@/lib/queries";

export default async function NewPlanPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string }>;
}) {
  const [locale, workspace, params] = await Promise.all([getLocale(), getWorkspace(), searchParams]);
  const t = getDictionary(locale);
  const data = await getPickerData(workspace.id);

  const initialKind =
    params.kind === "installment"
      ? "installment"
      : params.kind === "subscription"
        ? "subscription"
        : "recurring";

  return (
    <main className="flex flex-col gap-4">
      <header className="flex items-center gap-2">
        <BackLink fallback="/plans" />
        <h1 className="text-lg font-semibold">
          {initialKind === "installment"
            ? t.plans.newInstallment
            : initialKind === "subscription"
              ? t.plans.newSubscription
              : t.plans.newRecurring}
        </h1>
      </header>

      <PlanForm data={data} initialKind={initialKind} />
    </main>
  );
}
