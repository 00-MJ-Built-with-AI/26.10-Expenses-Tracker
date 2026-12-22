import { CardColumns } from "@/components/ui/columns";
import { cardColumns } from "@/lib/layout-prefs";
import { AccountGrid } from "@/components/accounts/account-grid";
import { AddAccountButton } from "@/components/settings/account-manager";
import { getAccountOverview } from "@/lib/accounts";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";

export default async function AccountsPage() {
  const [locale, workspace] = await Promise.all([getLocale(), getWorkspace()]);
  const t = getDictionary(locale);
  const accounts = await getAccountOverview(workspace.id, workspace.monthStartDay);

  return (
    <main className="pb-6">
      <CardColumns
        id="accounts"
        count={await cardColumns("accounts", 3)}
        toolbar={
          <div className="flex items-center gap-5">
            <h1 className="text-xl font-semibold">{t.accounts.title}</h1>
            <AddAccountButton />
          </div>
        }
      >

      {accounts.length === 0 && (
        <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
          {t.accounts.empty}
        </p>
      )}

      <AccountGrid accounts={accounts} />
      </CardColumns>
    </main>
  );
}
