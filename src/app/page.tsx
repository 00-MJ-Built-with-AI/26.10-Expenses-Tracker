import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { TransactionList } from "@/components/transactions/transaction-list";
import { AccountStrip } from "@/components/home/account-strip";
import { DueList } from "@/components/due/due-list";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";
import {
  getAccountBalances,
  getDueOccurrences,
  getPeriodSummary,
  getPreviousPeriodSummary,
  getRecentTransactions,
  horizonForCycles,
} from "@/lib/queries";
import { formatMoney } from "@/lib/money";
import { formatMonth, today } from "@/lib/dates";
import { cn } from "@/lib/cn";

export default async function HomePage() {
  const [locale, workspace] = await Promise.all([getLocale(), getWorkspace()]);
  const t = getDictionary(locale);

  const [summary, previous, accounts, due, recent] = await Promise.all([
    getPeriodSummary(workspace.id, workspace.monthStartDay),
    getPreviousPeriodSummary(workspace.id, workspace.monthStartDay),
    getAccountBalances(workspace.id),
    // This month plus the next two, so a quarterly bill or an installment
    // several weeks out is still visible rather than vanishing until it's
    // almost late.
    getDueOccurrences(workspace.id, horizonForCycles(workspace.monthStartDay, 3)),
    getRecentTransactions(workspace.id, 12),
  ]);

  const money = (minor: number) => formatMoney(minor, workspace.currency, { locale });

  const change =
    previous.spent > 0 ? Math.round(((summary.spent - previous.spent) / previous.spent) * 100) : null;

  return (
    <main className="flex flex-col gap-6 pb-6">
      <header className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">{t.app.name}</h1>
        <span className="text-sm text-muted">{formatMonth(today(), locale)}</span>
      </header>

      {/* One column on a phone; on a wide screen the money summary and accounts
          sit beside what's due and what just happened, so nothing needs scrolling. */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
        <div className="flex flex-col gap-6">
          <Link
            href="/reports"
            className="card block p-4 transition hover:border-accent/40 active:scale-[0.99]"
          >
            <div className="mb-3 flex items-baseline justify-between">
              <span className="text-sm text-muted">{t.home.thisMonth}</span>
              {change !== null && (
                <span className={cn("text-xs", change > 0 ? "text-expense" : "text-income")}>
                  {t.home.vsLastMonth(change)}
                </span>
              )}
            </div>

            <div className="tnum mb-4 text-3xl font-semibold lg:text-4xl">
              {money(summary.spent)}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Stat label={t.home.earned} value={money(summary.earned)} tone="income" />
              <Stat
                label={t.home.net}
                value={money(summary.net)}
                tone={summary.net >= 0 ? "income" : "expense"}
              />
            </div>
          </Link>

          <AccountStrip accounts={accounts} title={t.home.accounts} totalLabel={t.home.totalBalance} />
        </div>

        <div className="flex flex-col gap-6">
          {due.length > 0 && (
            <section>
              <SectionHeader
                title={t.home.dueSoon}
                href="/plans"
                seeAll={t.common.seeAll}
                meta={money(due.reduce((sum, item) => sum + item.plannedAmount, 0))}
              />
              <DueList occurrences={due} compact />
            </section>
          )}

          <section>
            <SectionHeader title={t.home.recent} href="/transactions" seeAll={t.common.seeAll} />
            <TransactionList transactions={recent} emptyMessage={t.home.noTransactions} />
          </section>
        </div>
      </div>
    </main>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: "income" | "expense" }) {
  return (
    <div className="rounded-xl bg-surface2 px-3 py-2.5">
      <div className="text-xs text-muted">{label}</div>
      <div className={cn("tnum font-semibold", tone === "income" ? "text-income" : "text-expense")}>
        {value}
      </div>
    </div>
  );
}

function SectionHeader({
  title,
  href,
  seeAll,
  meta,
}: {
  title: string;
  href: string;
  seeAll: string;
  /** Optional figure shown beside the title — e.g. the total still to pay. */
  meta?: string;
}) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2 px-1">
      <h2 className="flex min-w-0 items-baseline gap-2 font-semibold">
        <span className="truncate">{title}</span>
        {meta && <span className="tnum shrink-0 text-xs font-normal text-muted">{meta}</span>}
      </h2>
      <Link href={href} className="flex shrink-0 items-center gap-0.5 text-xs text-muted">
        {seeAll}
        <ChevronLeft className="size-4 rotate-180 flip-rtl" />
      </Link>
    </div>
  );
}
