import { BackLink } from "@/components/shell/back";
import { notFound } from "next/navigation";

import { Columns } from "@/components/ui/columns";
import { columnWidths } from "@/lib/layout-prefs";
import { AccountPanel } from "@/components/accounts/account-panel";
import { HistoryPanel } from "@/components/history/history-panel";
import { TransactionList } from "@/components/transactions/transaction-list";
import { UpcomingList } from "@/components/transactions/upcoming-list";
import { getAccountOverview } from "@/lib/accounts";
import { displayName } from "@/lib/display";
import { getDictionary } from "@/lib/i18n";
import { getDueOccurrences, getFilteredTransactions, getOpenDebts, horizonForCycles } from "@/lib/queries";
import { getLocale, getWorkspace } from "@/lib/workspace";

/** One card or account: its plans, what's coming, and every entry, editable in place. */
export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, locale, workspace] = await Promise.all([params, getLocale(), getWorkspace()]);
  const t = getDictionary(locale);

  const [accounts, entries, due, debts] = await Promise.all([
    getAccountOverview(workspace.id, workspace.monthStartDay),
    getFilteredTransactions({
      workspaceId: workspace.id,
      // On a card, also the payments made for it from the bank.
      OR: [{ accountId: id }, { toAccountId: id }, { plan: { accountId: id, account: { type: "card" } } }],
    }),
    getDueOccurrences(workspace.id, horizonForCycles(workspace.monthStartDay, 3), 500),
    getOpenDebts(workspace.id, { accountId: id }),
  ]);

  const account = accounts.find((a) => a.id === id);
  if (!account) notFound();

  const upcoming = due.filter((item) => (item.overrideAccountId ?? item.plan.account.id) === id);

  return (
    <main className="flex flex-col gap-4 pb-6">
      <header className="flex items-center gap-2">
        <BackLink fallback="/accounts" />
        <h1 className="truncate text-lg font-semibold">{displayName(account, locale)}</h1>
      </header>

      <Columns id="account" widths={await columnWidths("account", [1, 1, 1.4])} defaults={[1, 1, 1.4]}>
        <div className="flex flex-col gap-4">
          <AccountPanel account={account} linked={false} />
          <HistoryPanel entity="Account" rowId={account.id} />
        </div>

        <section>
          <h2 className="mb-2 px-1 font-semibold">{t.txn.upcoming}</h2>
          <UpcomingList occurrences={upcoming} debts={debts} />
        </section>

        <section>
          <h2 className="mb-2 flex items-baseline gap-2 px-1 font-semibold">
            {t.accounts.entriesHere}
            <span className="tnum text-xs font-normal text-muted">{entries.count}</span>
          </h2>
          <TransactionList transactions={entries.transactions} emptyMessage={t.txn.emptyGroup} />
        </section>
      </Columns>
    </main>
  );
}
