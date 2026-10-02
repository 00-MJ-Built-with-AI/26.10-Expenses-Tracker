import { Suspense } from "react";

import { TransactionList } from "@/components/transactions/transaction-list";
import { GroupList } from "@/components/transactions/group-list";
import { FilterBar } from "@/components/transactions/filter-bar";
import { ViewSwitcher } from "@/components/transactions/view-switcher";
import { ActiveFilters } from "@/components/transactions/active-filters";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";
import {
  getFilteredTotals,
  getFilteredTransactions,
  getScheduledInRange,
} from "@/lib/queries";
import { getGroupedTotals, type GroupDimension } from "@/lib/grouping";
import { buildWhere, parseFilters } from "@/lib/filters";

const DIMENSIONS: GroupDimension[] = ["area", "category", "account"];

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [locale, workspace, params] = await Promise.all([getLocale(), getWorkspace(), searchParams]);
  const t = getDictionary(locale);

  const filters = parseFilters(params, workspace.currency);
  const where = buildWhere(workspace.id, filters);

  const view = params.view === "groups" ? "groups" : "list";
  const rawBy = Array.isArray(params.by) ? params.by[0] : params.by;
  const by: GroupDimension = DIMENSIONS.includes(rawBy as GroupDimension)
    ? (rawBy as GroupDimension)
    : "category";

  // Only the data the chosen view needs is fetched; the others are skipped.
  const [totals, listData, scheduled, grouped] = await Promise.all([
    getFilteredTotals(where),
    view === "list" ? getFilteredTransactions(where) : Promise.resolve(null),
    view === "list" ? getScheduledInRange(workspace.id, filters) : Promise.resolve([]),
    view === "groups"
      ? getGroupedTotals(workspace.id, where, by, {
          uncategorised: t.txn.uncategorised,
          unassigned: t.txn.unassigned,
        })
      : Promise.resolve(null),
  ]);

  const count = listData?.count ?? grouped?.slices.reduce((sum, s) => sum + s.count, 0) ?? 0;

  return (
    <main className="flex flex-col gap-4 pb-6 lg:max-w-3xl">
      <h1 className="text-xl font-semibold">{t.nav.transactions}</h1>

      {/* useSearchParams needs a boundary so the rest of the page can stream. */}
      <Suspense fallback={<div className="h-11 rounded-xl bg-surface2" />}>
        <ViewSwitcher monthStartDay={workspace.monthStartDay} />
        <FilterBar />
        <ActiveFilters
          count={count}
          totalExpense={totals.expense}
          totalIncome={totals.income}
        />

        {view === "groups" && grouped ? (
          <GroupList slices={grouped.slices} by={by} totalExpense={grouped.totalExpense} />
        ) : (
          <TransactionList
            transactions={listData?.transactions ?? []}
            scheduled={scheduled}
            emptyMessage={t.home.noTransactions}
          />
        )}
      </Suspense>
    </main>
  );
}
