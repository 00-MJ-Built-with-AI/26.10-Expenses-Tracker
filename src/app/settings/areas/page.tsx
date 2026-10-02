import { AreaManager } from "@/components/settings/area-manager";
import { SettingsHeader } from "@/components/settings/settings-header";
import { db } from "@/lib/db";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";

export default async function AreasPage() {
  const [locale, workspace] = await Promise.all([getLocale(), getWorkspace()]);
  const t = getDictionary(locale);

  const areas = await db.area.findMany({
    where: { workspaceId: workspace.id },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true, name: true, nameAr: true, color: true, icon: true, archived: true,
      _count: { select: { transactions: true } },
    },
  });

  return (
    <main className="flex flex-col gap-4 pb-6 lg:max-w-3xl">
      <SettingsHeader title={t.areas.title} subtitle={t.areas.subtitle} />
      <AreaManager areas={areas} />
    </main>
  );
}
