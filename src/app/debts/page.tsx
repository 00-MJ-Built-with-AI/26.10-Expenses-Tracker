import { DebtManager } from "@/components/debts/debt-manager";
import { db } from "@/lib/db";
import { cardColumns } from "@/lib/layout-prefs";
import { DEBT_SELECT } from "@/lib/queries";
import { getWorkspace } from "@/lib/workspace";

export default async function DebtsPage() {
  const workspace = await getWorkspace();

  const people = await db.person.findMany({
    where: { workspaceId: workspace.id, archived: false },
    orderBy: { name: "asc" },
    select: {
      id: true, name: true, phone: true, note: true, sortOrder: true,
      entries: {
        orderBy: { date: "desc" },
        select: DEBT_SELECT,
      },
    },
  });

  return (
    <main className="flex flex-col gap-4 pb-6">
      <DebtManager people={people} cards={await cardColumns("debts", 3)} />
    </main>
  );
}
