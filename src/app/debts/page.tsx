import { DebtManager } from "@/components/debts/debt-manager";
import { SettingsHeader } from "@/components/settings/settings-header";
import { db } from "@/lib/db";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";

export default async function DebtsPage() {
  const [locale, workspace] = await Promise.all([getLocale(), getWorkspace()]);
  const t = getDictionary(locale);

  const people = await db.person.findMany({
    where: { workspaceId: workspace.id, archived: false },
    orderBy: { name: "asc" },
    select: {
      id: true, name: true, phone: true, note: true,
      entries: {
        orderBy: { date: "desc" },
        select: {
          id: true, direction: true, amount: true, settledAmount: true,
          currency: true, date: true, note: true,
        },
      },
    },
  });

  return (
    <main className="flex flex-col gap-4 pb-6 lg:max-w-3xl">
      <SettingsHeader title={t.debts.title} subtitle={t.debts.subtitle} />
      <DebtManager people={people} />
    </main>
  );
}
