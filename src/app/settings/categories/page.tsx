import { CategoryManager } from "@/components/settings/category-manager";
import { SettingsHeader } from "@/components/settings/settings-header";
import { db } from "@/lib/db";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";

export default async function CategoriesPage() {
  const [locale, workspace] = await Promise.all([getLocale(), getWorkspace()]);
  const t = getDictionary(locale);

  const categories = await db.category.findMany({
    where: { workspaceId: workspace.id },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true, name: true, nameAr: true, color: true, icon: true, kind: true,
      parentId: true, archived: true,
      _count: { select: { transactions: true } },
    },
  });

  return (
    <main className="flex flex-col gap-4 pb-6 lg:max-w-3xl">
      <SettingsHeader title={t.categories.title} subtitle={t.categories.subtitle} />
      <CategoryManager categories={categories} />
    </main>
  );
}
