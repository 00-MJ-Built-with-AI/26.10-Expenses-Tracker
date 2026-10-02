import { TemplateManager } from "@/components/settings/template-manager";
import { SettingsHeader } from "@/components/settings/settings-header";
import { db } from "@/lib/db";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";

export default async function TemplatesPage() {
  const [locale, workspace] = await Promise.all([getLocale(), getWorkspace()]);
  const t = getDictionary(locale);

  const templates = await db.template.findMany({
    where: { workspaceId: workspace.id },
    orderBy: [{ useCount: "desc" }, { sortOrder: "asc" }],
  });

  return (
    <main className="flex flex-col gap-4 pb-6 lg:max-w-3xl">
      <SettingsHeader title={t.templates.title} subtitle={t.templates.subtitle} />
      <TemplateManager templates={templates} />
    </main>
  );
}
