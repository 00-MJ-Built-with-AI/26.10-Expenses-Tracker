/**
 * Grouped totals for the "Groups" view on the activity screen.
 *
 * The chronological list answers "what happened lately". This answers the other
 * question people actually have — "where is my money going?" — by rolling the
 * same filtered set up by area, category or account.
 *
 * It takes the SAME `where` clause the list uses, so switching between the two
 * views can never show a different slice of data.
 */

import { db } from "./db";

export type GroupDimension = "area" | "category" | "account";

export type GroupSlice = {
  id: string | null;
  name: string;
  nameAr: string | null;
  /** Parent category name, when grouping by category. */
  subtitle: string | null;
  icon: string;
  color: string;
  count: number;
  expense: number;
  income: number;
  /** Share of the total expense, 0-1, used for the bar width. */
  share: number;
};

type Bucket = { count: number; expense: number; income: number };

function bucketFor(map: Map<string | null, Bucket>, key: string | null): Bucket {
  let bucket = map.get(key);
  if (!bucket) {
    bucket = { count: 0, expense: 0, income: 0 };
    map.set(key, bucket);
  }
  return bucket;
}

export async function getGroupedTotals(
  workspaceId: string,
  where: object,
  by: GroupDimension,
  labels: { uncategorised: string; unassigned: string },
): Promise<{ slices: GroupSlice[]; totalExpense: number; totalIncome: number }> {
  const buckets = new Map<string | null, Bucket>();

  /**
   * Three explicit branches rather than a dynamic field name: Prisma's groupBy
   * types are keyed to the literal column, and losing that would mean casting
   * away the very thing that catches a typo here.
   */
  if (by === "area") {
    const rows = await db.transaction.groupBy({
      by: ["areaId", "type"],
      where,
      _sum: { baseAmount: true },
      _count: { _all: true },
    });
    for (const row of rows) accumulate(bucketFor(buckets, row.areaId), row);
  } else if (by === "category") {
    const rows = await db.transaction.groupBy({
      by: ["categoryId", "type"],
      where,
      _sum: { baseAmount: true },
      _count: { _all: true },
    });
    for (const row of rows) accumulate(bucketFor(buckets, row.categoryId), row);
  } else {
    const rows = await db.transaction.groupBy({
      by: ["accountId", "type"],
      where,
      _sum: { baseAmount: true },
      _count: { _all: true },
    });
    for (const row of rows) accumulate(bucketFor(buckets, row.accountId), row);
  }

  const [areas, categories, accounts] = await Promise.all([
    by === "area"
      ? db.area.findMany({ where: { workspaceId }, select: { id: true, name: true, nameAr: true, icon: true, color: true } })
      : [],
    by === "category"
      ? db.category.findMany({
          where: { workspaceId },
          select: {
            id: true, name: true, nameAr: true, icon: true, color: true,
            parent: { select: { name: true, nameAr: true } },
          },
        })
      : [],
    by === "account"
      ? db.account.findMany({ where: { workspaceId }, select: { id: true, name: true, nameAr: true, icon: true, color: true } })
      : [],
  ]);

  const lookup = new Map<
    string,
    { name: string; nameAr: string | null; icon: string; color: string; subtitle: string | null }
  >();

  for (const area of areas) lookup.set(area.id, { ...area, subtitle: null });
  for (const account of accounts) lookup.set(account.id, { ...account, subtitle: null });
  for (const category of categories) {
    lookup.set(category.id, {
      name: category.name,
      nameAr: category.nameAr,
      icon: category.icon,
      color: category.color,
      subtitle: category.parent?.name ?? null,
    });
  }

  const totalExpense = [...buckets.values()].reduce((sum, bucket) => sum + bucket.expense, 0);
  const totalIncome = [...buckets.values()].reduce((sum, bucket) => sum + bucket.income, 0);

  const fallbackName = by === "area" ? labels.unassigned : labels.uncategorised;

  const slices = [...buckets.entries()]
    .map(([id, bucket]) => {
      const meta = id ? lookup.get(id) : null;
      return {
        id,
        name: meta?.name ?? fallbackName,
        nameAr: meta?.nameAr ?? null,
        subtitle: meta?.subtitle ?? null,
        icon: meta?.icon ?? "circle-ellipsis",
        color: meta?.color ?? "#8b90b8",
        count: bucket.count,
        expense: bucket.expense,
        income: bucket.income,
        share: totalExpense > 0 ? bucket.expense / totalExpense : 0,
      };
    })
    // Biggest spend first — the thing you opened this screen to find.
    .sort((a, b) => b.expense - a.expense || b.income - a.income || b.count - a.count);

  return { slices, totalExpense, totalIncome };
}

function accumulate(
  bucket: Bucket,
  row: { type: string; _sum: { baseAmount: number | null }; _count: { _all: number } },
) {
  const amount = row._sum.baseAmount ?? 0;
  bucket.count += row._count._all;
  // Transfers move money between your own accounts, so they're neither spend
  // nor income — but they still count as entries.
  if (row.type === "expense") bucket.expense += amount;
  else if (row.type === "income" || row.type === "adjustment") bucket.income += amount;
}
