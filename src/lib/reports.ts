/**
 * Reporting queries.
 *
 * Everything here sums `baseAmount` — the workspace-currency figure stored on
 * each transaction — so a USD purchase and a JOD one can be added together
 * without re-doing conversions at read time.
 */

import { db } from "./db";
import { LOOSE_ON_CARD } from "./card";
import { addDays, cycleRange, type PlainDate } from "./dates";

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
    where: { workspaceId, type: "expense", date: { gte: start, lte: end }, NOT: LOOSE_ON_CARD },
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
    where: { workspaceId, type: "expense", date: { gte: start, lte: end }, NOT: LOOSE_ON_CARD },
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
      where: { workspaceId, type: "expense", date: { gte: start, lte: end }, NOT: LOOSE_ON_CARD },
      _sum: { baseAmount: true },
    }),
    db.transaction.groupBy({
      by: ["areaId"],
      where: { workspaceId, type: "expense", date: { gte: start, lte: end }, NOT: LOOSE_ON_CARD },
      _sum: { baseAmount: true },
    }),
    db.transaction.aggregate({
      where: { workspaceId, type: "expense", date: { gte: start, lte: end }, NOT: LOOSE_ON_CARD },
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

  const progress = budgets.map((budget) => {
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
  // Whatever needs a look comes first.
  return progress.sort((a, b) => b.ratio - a.ratio || b.amount - a.amount);
}

/** Minor units spent per category id, last month and this one. */
export type CategorySpend = Record<string, { last: number; now: number }>;

/** What each category costs, to set a limit by. A parent includes its children. */
export async function getCategorySpend(
  workspaceId: string,
  start: PlainDate,
  end: PlainDate,
  monthStartDay: number,
): Promise<CategorySpend> {
  const last = cycleRange(addDays(start, -1), monthStartDay);
  const sums = (from: PlainDate, to: PlainDate) =>
    db.transaction.groupBy({
      by: ["categoryId"],
      where: { workspaceId, type: "expense", categoryId: { not: null }, date: { gte: from, lte: to }, NOT: LOOSE_ON_CARD },
      _sum: { baseAmount: true },
    });
  const [before, now, categories] = await Promise.all([
    sums(last.start, last.end),
    sums(start, end),
    db.category.findMany({ where: { workspaceId }, select: { id: true, parentId: true } }),
  ]);
  const parents = new Map(categories.map((category) => [category.id, category.parentId]));
  const out: CategorySpend = {};
  for (const [rows, column] of [[before, "last"], [now, "now"]] as const) {
    for (const row of rows) {
      for (const id of [row.categoryId, parents.get(row.categoryId!)]) {
        if (id) (out[id] ??= { last: 0, now: 0 })[column] += row._sum.baseAmount ?? 0;
      }
    }
  }
  return out;
}
