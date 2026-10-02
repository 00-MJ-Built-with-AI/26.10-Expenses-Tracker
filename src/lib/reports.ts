/**
 * Reporting queries.
 *
 * Everything here sums `baseAmount` — the workspace-currency figure stored on
 * each transaction — so a USD purchase and a JOD one can be added together
 * without re-doing conversions at read time.
 */

import { db } from "./db";
import { getAccountBalances } from "./queries";
import { addMonths, cycleRange, today, type PlainDate } from "./dates";

export type BreakdownSlice = {
  id: string | null;
  name: string;
  nameAr: string | null;
  color: string;
  icon: string;
  amount: number;
  /** Share of the period's total spend, 0-1. */
  share: number;
};

/**
 * Spend per category for a period, leaf categories first.
 *
 * Uncategorised spending gets its own slice rather than being dropped — hiding
 * it would make the percentages lie.
 */
export async function getCategoryBreakdown(
  workspaceId: string,
  start: PlainDate,
  end: PlainDate,
): Promise<{ slices: BreakdownSlice[]; total: number }> {
  const rows = await db.transaction.groupBy({
    by: ["categoryId"],
    where: { workspaceId, type: "expense", date: { gte: start, lte: end } },
    _sum: { baseAmount: true },
  });

  const categories = await db.category.findMany({
    where: { workspaceId },
    select: { id: true, name: true, nameAr: true, color: true, icon: true },
  });
  const byId = new Map(categories.map((category) => [category.id, category]));

  const total = rows.reduce((sum, row) => sum + (row._sum.baseAmount ?? 0), 0);

  const slices = rows
    .map((row) => {
      const category = row.categoryId ? byId.get(row.categoryId) : null;
      const amount = row._sum.baseAmount ?? 0;
      return {
        id: row.categoryId,
        name: category?.name ?? "Uncategorised",
        nameAr: category?.nameAr ?? "بدون تصنيف",
        color: category?.color ?? "#8b90b8",
        icon: category?.icon ?? "circle-ellipsis",
        amount,
        share: total > 0 ? amount / total : 0,
      };
    })
    .filter((slice) => slice.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  return { slices, total };
}

export async function getAreaBreakdown(
  workspaceId: string,
  start: PlainDate,
  end: PlainDate,
): Promise<{ slices: BreakdownSlice[]; total: number }> {
  const rows = await db.transaction.groupBy({
    by: ["areaId"],
    where: { workspaceId, type: "expense", date: { gte: start, lte: end } },
    _sum: { baseAmount: true },
  });

  const areas = await db.area.findMany({
    where: { workspaceId },
    select: { id: true, name: true, nameAr: true, color: true, icon: true },
  });
  const byId = new Map(areas.map((area) => [area.id, area]));

  const total = rows.reduce((sum, row) => sum + (row._sum.baseAmount ?? 0), 0);

  const slices = rows
    .map((row) => {
      const area = row.areaId ? byId.get(row.areaId) : null;
      const amount = row._sum.baseAmount ?? 0;
      return {
        id: row.areaId,
        name: area?.name ?? "Unassigned",
        nameAr: area?.nameAr ?? "غير محدد",
        color: area?.color ?? "#8b90b8",
        icon: area?.icon ?? "circle-ellipsis",
        amount,
        share: total > 0 ? amount / total : 0,
      };
    })
    .filter((slice) => slice.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  return { slices, total };
}

export type ForecastMonth = {
  /** First day of the cycle, used as the key and for the label. */
  start: PlainDate;
  end: PlainDate;
  dueExpenses: number;
  dueIncome: number;
  /** Running balance after this cycle's scheduled items. */
  projectedBalance: number;
};

/**
 * Where the balance lands over the coming months, given everything already
 * scheduled.
 *
 * This is deliberately only the SCHEDULED items — recurring bills and
 * installments. It doesn't try to predict discretionary spending, because a
 * guess dressed up as a projection is worse than no projection.
 */
export async function getForecast(
  workspaceId: string,
  monthStartDay: number,
  months = 6,
): Promise<{ startingBalance: number; stillDueThisCycle: number; cycles: ForecastMonth[] }> {
  const balances = await getAccountBalances(workspaceId);
  const startingBalance = balances
    .filter((account) => account.includeInTotals)
    .reduce((sum, account) => sum + account.balance, 0);

  const horizon = addMonths(today(), months);
  const occurrences = await db.occurrence.findMany({
    where: {
      workspaceId,
      status: "due",
      dueDate: { lte: horizon },
      plan: { status: "active" },
    },
    select: { dueDate: true, plannedAmount: true, plan: { select: { txType: true } } },
  });

  const cycles: ForecastMonth[] = [];
  let running = startingBalance;
  let cursor = today();

  for (let index = 0; index < months; index += 1) {
    const { start, end } = cycleRange(cursor, monthStartDay);

    // Overdue items belong to the first cycle — they're still owed today, not
    // in whatever month they were originally due.
    const inCycle = occurrences.filter((occurrence) =>
      index === 0
        ? occurrence.dueDate <= end
        : occurrence.dueDate >= start && occurrence.dueDate <= end,
    );

    const dueExpenses = inCycle
      .filter((occurrence) => occurrence.plan.txType === "expense")
      .reduce((sum, occurrence) => sum + occurrence.plannedAmount, 0);
    const dueIncome = inCycle
      .filter((occurrence) => occurrence.plan.txType === "income")
      .reduce((sum, occurrence) => sum + occurrence.plannedAmount, 0);

    running = running + dueIncome - dueExpenses;
    cycles.push({ start, end, dueExpenses, dueIncome, projectedBalance: running });

    cursor = addMonths(start, 1);
  }

  return {
    startingBalance,
    stillDueThisCycle: cycles[0]?.dueExpenses ?? 0,
    cycles,
  };
}

export type BudgetProgress = {
  id: string;
  scope: string;
  /** Kept so the editor can pre-select the budget's target. */
  categoryId: string | null;
  areaId: string | null;
  label: string;
  labelAr: string | null;
  color: string;
  icon: string;
  amount: number;
  spent: number;
  /** Spent ÷ budget. Can exceed 1. */
  ratio: number;
  remaining: number;
};

export async function getBudgetProgress(
  workspaceId: string,
  start: PlainDate,
  end: PlainDate,
): Promise<BudgetProgress[]> {
  const budgets = await db.budget.findMany({
    where: { workspaceId, archived: false },
    include: {
      category: { select: { name: true, nameAr: true, color: true, icon: true } },
      area: { select: { name: true, nameAr: true, color: true, icon: true } },
    },
  });
  if (budgets.length === 0) return [];

  const [byCategory, byArea, totalRow] = await Promise.all([
    db.transaction.groupBy({
      by: ["categoryId"],
      where: { workspaceId, type: "expense", date: { gte: start, lte: end } },
      _sum: { baseAmount: true },
    }),
    db.transaction.groupBy({
      by: ["areaId"],
      where: { workspaceId, type: "expense", date: { gte: start, lte: end } },
      _sum: { baseAmount: true },
    }),
    db.transaction.aggregate({
      where: { workspaceId, type: "expense", date: { gte: start, lte: end } },
      _sum: { baseAmount: true },
    }),
  ]);

  // A budget on a parent category should count what was spent in its children
  // too, otherwise a "Food" budget would ignore every "Groceries" entry.
  const children = await db.category.findMany({
    where: { workspaceId },
    select: { id: true, parentId: true },
  });
  const childrenOf = new Map<string, string[]>();
  for (const category of children) {
    if (!category.parentId) continue;
    const list = childrenOf.get(category.parentId) ?? [];
    list.push(category.id);
    childrenOf.set(category.parentId, list);
  }

  const categorySpend = new Map(
    byCategory.map((row) => [row.categoryId ?? "", row._sum.baseAmount ?? 0]),
  );
  const areaSpend = new Map(byArea.map((row) => [row.areaId ?? "", row._sum.baseAmount ?? 0]));
  const totalSpend = totalRow._sum.baseAmount ?? 0;

  return budgets.map((budget) => {
    let spent = 0;
    if (budget.scope === "total") {
      spent = totalSpend;
    } else if (budget.scope === "area" && budget.areaId) {
      spent = areaSpend.get(budget.areaId) ?? 0;
    } else if (budget.scope === "category" && budget.categoryId) {
      spent = categorySpend.get(budget.categoryId) ?? 0;
      for (const childId of childrenOf.get(budget.categoryId) ?? []) {
        spent += categorySpend.get(childId) ?? 0;
      }
    }

    const source = budget.scope === "area" ? budget.area : budget.category;

    return {
      id: budget.id,
      scope: budget.scope,
      categoryId: budget.categoryId,
      areaId: budget.areaId,
      label: source?.name ?? "Everything",
      labelAr: source?.nameAr ?? "كل شيء",
      color: source?.color ?? "#6c7fff",
      icon: source?.icon ?? "wallet",
      amount: budget.amount,
      spent,
      ratio: budget.amount > 0 ? spent / budget.amount : 0,
      remaining: budget.amount - spent,
    };
  });
}
