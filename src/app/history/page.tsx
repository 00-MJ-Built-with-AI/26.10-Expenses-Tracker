import { HistoryList } from "@/components/history/history-list";
import { getHistory } from "@/lib/history";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";

export default async function HistoryPage() {
  const [locale, workspace] = await Promise.all([getLocale(), getWorkspace()]);
  const t = getDictionary(locale);
  const entries = await getHistory(workspace.id, { take: 200 });

  return (
    <main className="flex flex-col gap-4 pb-6">
      <header>
        <h1 className="text-xl font-semibold">{t.history.title}</h1>
        <p className="text-sm text-muted">{t.history.subtitle}</p>
      </header>

      {entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line px-4 py-12 text-center">
          <p className="font-medium">{t.history.empty}</p>
          <p className="mt-1 text-sm text-muted">{t.history.emptyBody}</p>
        </div>
      ) : (
        <div className="card p-1">
          <HistoryList entries={entries} />
        </div>
      )}
    </main>
  );
}
