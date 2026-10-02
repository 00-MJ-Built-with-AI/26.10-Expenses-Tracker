import Link from "next/link";
import { ChevronLeft } from "lucide-react";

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

  const initialKind = params.kind === "installment" ? "installment" : "recurring";

  return (
    <main className="flex flex-col gap-4 lg:max-w-2xl">
      <header className="flex items-center gap-2">
        <Link href="/plans" className="rounded-lg p-2 text-muted transition active:bg-surface2">
          <ChevronLeft className="size-5 flip-rtl" />
        </Link>
        <h1 className="text-lg font-semibold">
          {initialKind === "installment" ? t.plans.newInstallment : t.plans.newRecurring}
        </h1>
      </header>

      <PlanForm data={data} initialKind={initialKind} />
    </main>
  );
}
