import { BreakdownList } from "@/components/reports/breakdown-list";
import { BudgetManager } from "@/components/reports/budget-manager";
import { ForecastCard } from "@/components/reports/forecast-card";
import { MonthNav } from "@/components/reports/month-nav";
import { getDictionary } from "@/lib/i18n";
import { getLocale, getWorkspace } from "@/lib/workspace";
import { getPeriodSummary } from "@/lib/queries";
import {
  getAreaBreakdown,
  getBudgetProgress,
  getCategoryBreakdown,
  getCategorySpend,
} from "@/lib/reports";
import { countUncategorised } from "@/lib/categorise";
import { CategoriseLink } from "@/components/categorise/categorise-link";
import { getJourney } from "@/lib/journey";
import { columnWidths } from "@/lib/layout-prefs";
import { Columns } from "@/components/ui/columns";
import { formatMoney } from "@/lib/money";
import { cycleRange, isPlainDate, today } from "@/lib/dates";
import { cn } from "@/lib/cn";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ d?: string }>;
}) {
  const [locale, workspace, params] = await Promise.all([getLocale(), getWorkspace(), searchParams]);
  const t = getDictionary(locale);

  const anchor = isPlainDate(params.d) ? params.d : today();
  const { start, end } = cycleRange(anchor, workspace.monthStartDay);

  const [summary, categories, areas, budgets, journey, spend, uncategorised] = await Promise.all([
    getPeriodSummary(workspace.id, workspace.monthStartDay, anchor),
    getCategoryBreakdown(workspace.id, start, end),
    getAreaBreakdown(workspace.id, start, end),
    getBudgetProgress(workspace.id, start, end),
    getJourney(workspace.id, workspace.monthStartDay, 6),
    getCategorySpend(workspace.id, start, end, workspace.monthStartDay),
    countUncategorised(workspace.id),
  ]);

  const money = (minor: number) => formatMoney(minor, workspace.currency, { locale });

  return (
    <main className="flex flex-col gap-6 pb-6">
      <header className="flex flex-col items-start gap-3">
        <h1 className="text-xl font-semibold">{t.reports.title}</h1>
        <MonthNav anchor={anchor} cycleStart={start} />
        <CategoriseLink count={uncategorised} label={t.categorise.link(uncategorised)} />
      </header>

      <section className="card grid grid-cols-3 divide-x divide-line/60 p-3 rtl:divide-x-reverse">
        <Stat label={t.home.spent} value={money(summary.spent)} tone="expense" />
        <Stat label={t.home.earned} value={money(summary.earned)} tone="income" />
        <Stat
          label={t.home.net}
          value={money(summary.net)}
          tone={summary.net >= 0 ? "income" : "expense"}
        />
      </section>

      <Columns id="reports" widths={await columnWidths("reports", [1, 1, 1])} defaults={[1, 1, 1]}>
        <div className="flex flex-col gap-6">
          <BudgetManager budgets={budgets} spend={spend} />
          <ForecastCard startingBalance={journey.balance} months={journey.months} everyday={journey.everyday} />
        </div>

          <BreakdownList
            title={t.reports.byCategory}
            slices={categories.slices}
            total={categories.total}
          />
          <BreakdownList title={t.reports.byArea} slices={areas.slices} total={areas.total} />
      </Columns>
    </main>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "income" | "expense";
}) {
  return (
    <div className="px-2 text-center">
      <div className="text-xs text-muted">{label}</div>
      <div
        className={cn(
          "tnum truncate text-sm font-semibold",
          tone === "income" ? "text-income" : "text-expense",
        )}
      >
        {value}
      </div>
    </div>
  );
}
