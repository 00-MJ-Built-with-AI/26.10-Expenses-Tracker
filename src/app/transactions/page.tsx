import { Suspense } from "react";

import { Columns } from "@/components/ui/columns";
import { columnWidths } from "@/lib/layout-prefs";
import { UnpaidList } from "@/components/transactions/unpaid-list";
import { ShowPaidButton } from "@/components/transactions/show-paid-button";
import { TransactionList } from "@/components/transactions/transaction-list";
import { GroupList } from "@/components/transactions/group-list";
import { FilterButton, FilterPanel } from "@/components/transactions/filter-panel";
import { ViewSwitcher } from "@/components/transactions/view-switcher";
import { ActiveFilters } from "@/components/transactions/active-filters";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";
import {
  getFilteredTotals,
  getFilteredTransactions,
  getOpenDebts,
  getScheduledInRange,
} from "@/lib/queries";
import { countUncategorised } from "@/lib/categorise";
import { CategoriseLink } from "@/components/categorise/categorise-link";
import { getGroupedTotals, type GroupDimension } from "@/lib/grouping";
import { activeFilterCount, buildWhere, parseFilters, showsPaid } from "@/lib/filters";
import { formatMoney } from "@/lib/money";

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

  const paidShown = showsPaid(params, filters);

  const view = params.view === "groups" ? "groups" : "list";
  const rawBy = Array.isArray(params.by) ? params.by[0] : params.by;
  const by: GroupDimension = DIMENSIONS.includes(rawBy as GroupDimension)
    ? (rawBy as GroupDimension)
    : "category";

  // Only the data the chosen view needs is fetched; the others are skipped.
  const [totals, listData, scheduled, debts, uncategorised, grouped] = await Promise.all([
    getFilteredTotals(where),
    view === "list" ? getFilteredTransactions(where, paidShown ? 300 : 0) : Promise.resolve(null),
    view === "list" ? getScheduledInRange(workspace.id, filters) : Promise.resolve([]),
    view === "list" ? getOpenDebts(workspace.id, filters) : Promise.resolve([]),
    countUncategorised(workspace.id),
    view === "groups"
      ? getGroupedTotals(workspace.id, where, by, {
          uncategorised: t.txn.uncategorised,
          unassigned: t.txn.unassigned,
        })
      : Promise.resolve(null),
  ]);

  const count = listData?.count ?? grouped?.slices.reduce((sum, s) => sum + s.count, 0) ?? 0;

  const money = (minor: number) => formatMoney(minor, workspace.currency, { locale });
  const paidTotals = (
    <span className="tnum flex gap-3 text-xs text-muted">
      <span>{t.txn.entries(count)}</span>
      {totals.expense > 0 && <span className="text-expense">−{money(totals.expense)}</span>}
      {totals.income > 0 && <span className="text-income">+{money(totals.income)}</span>}
    </span>
  );

  // Moving money between your own accounts is never something you owe.
  const neverDue = filters.type === "transfer" || filters.type === "adjustment";

  const filterProps = {
    monthStartDay: workspace.monthStartDay,
    paidCount: count,
    paidShown,
    canHidePaid: view === "list",
  };

  return (
    <main className="pb-6">
      {/* useSearchParams needs a boundary so the rest of the page can stream. */}
      <Suspense fallback={<div className="h-11 rounded-xl bg-surface2" />}>
        {/* The list in the middle, every filter open beside it on the right. */}
        <Columns id="activity" from="lg" widths={await columnWidths("activity", [4, 1])} defaults={[4, 1]}>
          <div className="flex flex-col gap-4">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="me-auto text-xl font-semibold">{t.nav.transactions}</h1>
              <CategoriseLink count={uncategorised} label={t.categorise.link(uncategorised)} />
              <ViewSwitcher />
            </header>

            <FilterButton {...filterProps} />
            <ActiveFilters />

            {view === "groups" && grouped ? (
              <>
                {paidTotals}
                <GroupList slices={grouped.slices} by={by} totalExpense={grouped.totalExpense} />
              </>
            ) : (
              <Columns id="activity-lists" widths={await columnWidths("activity-lists", [1, 1])} defaults={[1, 1]}>
                {!neverDue && (
                  <section>
                    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 px-1">
                      <h2 className="font-semibold">
                        {t.txn.notPaid}
                        <span className="tnum ms-2 text-xs font-normal text-muted">{scheduled.length + debts.length}</span>
                      </h2>
                      {!paidShown && count > 0 && <ShowPaidButton count={count} />}
                    </div>
                    <UnpaidList occurrences={scheduled} debts={debts} columns={!paidShown} />
                  </section>
                )}

                {paidShown && (
                  <section>
                    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 px-1">
                      <h2 className="font-semibold">{t.txn.paidLabel}</h2>
                      {paidTotals}
                    </div>
                    <TransactionList
                      transactions={listData?.transactions ?? []}
                      emptyMessage={activeFilterCount(filters) > 0 ? t.common.noMatches : t.home.noTransactions}
                    />
                  </section>
                )}
              </Columns>
            )}
          </div>

          <FilterPanel {...filterProps} />
        </Columns>
      </Suspense>
    </main>
  );
}
