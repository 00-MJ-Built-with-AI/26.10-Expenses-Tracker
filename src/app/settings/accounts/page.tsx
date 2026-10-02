import { AccountManager } from "@/components/settings/account-manager";
import { SettingsHeader } from "@/components/settings/settings-header";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";
import { getAccountBalances } from "@/lib/queries";

export default async function AccountsPage() {
  const [locale, workspace] = await Promise.all([getLocale(), getWorkspace()]);
  const t = getDictionary(locale);

  const accounts = await getAccountBalances(workspace.id, { includeArchived: true });

  return (
    <main className="flex flex-col gap-4 pb-6 lg:max-w-3xl">
      <SettingsHeader title={t.accounts.title} subtitle={t.accounts.subtitle} />
      <AccountManager accounts={accounts} />
    </main>
  );
}
