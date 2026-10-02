import { db } from "./db";
import {
  addDays,
  addMonths,
  cycleRange,
  endOfYearPlusQuarter,
  today,
  type PlainDate,
} from "./dates";

/** Everything the quick-add sheet needs to render without a second round trip. */
export type PickerData = Awaited<ReturnType<typeof getPickerData>>;

export async function getPickerData(workspaceId: string) {
  const [accounts, areas, categories, templates, lastExpense, lastIncome] = await Promise.all([
    db.account.findMany({
      where: { workspaceId, archived: false },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true, name: true, nameAr: true, type: true, currency: true,
        icon: true, color: true, creditLimit: true,
      },
    }),
    db.area.findMany({
      where: { workspaceId, archived: false },
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, nameAr: true, color: true, icon: true },
    }),
    db.category.findMany({
      where: { workspaceId, archived: false },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: {
        id: true, name: true, nameAr: true, parentId: true, kind: true,
        icon: true, color: true,
      },
    }),
    // Most-used first: the whole point of a template is that it's the thing you
    // record constantly.
    db.template.findMany({
      where: { workspaceId },
      orderBy: [{ useCount: "desc" }, { sortOrder: "asc" }],
      take: 8,
      select: {
        id: true, title: true, titleAr: true, txType: true, amount: true, icon: true,
        accountId: true, areaId: true, categoryId: true, note: true,
      },
    }),
    // "Smart defaults" are simply what you did last — the single best predictor
    // of what you're about to do now.
    db.transaction.findFirst({
      where: { workspaceId, type: "expense" },
      orderBy: { createdAt: "desc" },
      select: { accountId: true, areaId: true, categoryId: true },
    }),
    db.transaction.findFirst({
      where: { workspaceId, type: "income" },
      orderBy: { createdAt: "desc" },
      select: { accountId: true, areaId: true, categoryId: true },
    }),
  ]);

  return {
    accounts,
    areas,
    categories,
    templates,
    defaults: {
      expense: {
        accountId: lastExpense?.accountId ?? accounts[0]?.id ?? null,
        areaId: lastExpense?.areaId ?? areas[0]?.id ?? null,
        categoryId: lastExpense?.categoryId ?? null,
      },
      income: {
        accountId: lastIncome?.accountId ?? accounts[0]?.id ?? null,
        areaId: lastIncome?.areaId ?? areas[0]?.id ?? null,
        categoryId: lastIncome?.categoryId ?? null,
      },
    },
  };
}

/**
 * Current balance per account.
 *
 * Balance = opening balance
 *         + income and incoming transfers and adjustments
 *         − expenses and outgoing transfers
 *
 * Computed from transactions rather than kept as a running column, so a
 * back-dated or corrected entry can never leave a stale figure behind.
 */
export async function getAccountBalances(
  workspaceId: string,
  { includeArchived = false }: { includeArchived?: boolean } = {},
) {
  const [accounts, outgoing, incoming] = await Promise.all([
    db.account.findMany({
      where: { workspaceId, ...(includeArchived ? {} : { archived: false }) },
      orderBy: { sortOrder: "asc" },
    }),
    db.transaction.groupBy({
      by: ["accountId", "type"],
      where: { workspaceId, type: { in: ["expense", "transfer"] } },
      _sum: { amount: true },
    }),
    db.transaction.groupBy({
      by: ["accountId", "type"],
      where: { workspaceId, type: { in: ["income", "adjustment"] } },
      _sum: { amount: true },
    }),
  ]);

  const transferIn = await db.transaction.groupBy({
    by: ["toAccountId"],
    where: { workspaceId, type: "transfer", toAccountId: { not: null } },
    _sum: { amount: true },
  });

  const out = new Map<string, number>();
  for (const row of outgoing) {
    out.set(row.accountId, (out.get(row.accountId) ?? 0) + (row._sum.amount ?? 0));
  }

  const inn = new Map<string, number>();
  for (const row of incoming) {
    inn.set(row.accountId, (inn.get(row.accountId) ?? 0) + (row._sum.amount ?? 0));
  }
  for (const row of transferIn) {
    if (!row.toAccountId) continue;
    inn.set(row.toAccountId, (inn.get(row.toAccountId) ?? 0) + (row._sum.amount ?? 0));
  }

  return accounts.map((account) => ({
    ...account,
    balance: account.openingBalance + (inn.get(account.id) ?? 0) - (out.get(account.id) ?? 0),
  }));
}

/** Spend, income and net for the financial period containing `date`. */
export async function getPeriodSummary(
  workspaceId: string,
  monthStartDay: number,
  date: PlainDate = today(),
) {
  const { start, end } = cycleRange(date, monthStartDay);

  const rows = await db.transaction.groupBy({
    by: ["type"],
    where: { workspaceId, date: { gte: start, lte: end }, type: { in: ["expense", "income"] } },
    _sum: { baseAmount: true },
  });

  const spent = rows.find((r) => r.type === "expense")?._sum.baseAmount ?? 0;
  const earned = rows.find((r) => r.type === "income")?._sum.baseAmount ?? 0;

  return { start, end, spent, earned, net: earned - spent };
}

/**
 * What a transaction row needs to render, plus the foreign keys the editor
 * needs to pre-select its pickers — carrying them here avoids a round trip
 * when a row is tapped.
 */
const TRANSACTION_ROW_SELECT = {
  id: true,
  type: true,
  amount: true,
  currency: true,
  date: true,
  note: true,
  payee: true,
  accountId: true,
  toAccountId: true,
  areaId: true,
  categoryId: true,
  planId: true,
  account: { select: { name: true, nameAr: true, icon: true, color: true } },
  toAccount: { select: { name: true, nameAr: true } },
  category: { select: { name: true, nameAr: true, icon: true, color: true } },
  area: { select: { name: true, nameAr: true, color: true } },
  attachments: { select: { id: true, fileName: true, mimeType: true } },
  // A transaction born from a plan should say so: "Piano", not "Expense".
  plan: {
    select: { title: true, titleAr: true, kind: true, count: true, downPayment: true },
  },
  // The slot it settled, so the row can show what it was DUE on next to what it
  // was actually PAID on.
  occurrence: { select: { dueDate: true, seq: true } },
} as const;

export async function getRecentTransactions(workspaceId: string, take = 15) {
  return db.transaction.findMany({
    where: { workspaceId },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take,
    select: TRANSACTION_ROW_SELECT,
  });
}

/** Spend and income for whatever the current filters select. */
export async function getFilteredTotals(where: object) {
  const rows = await db.transaction.groupBy({
    by: ["type"],
    where,
    _sum: { baseAmount: true },
  });

  return {
    expense: rows.find((row) => row.type === "expense")?._sum.baseAmount ?? 0,
    income: rows.find((row) => row.type === "income")?._sum.baseAmount ?? 0,
  };
}

/** Filtered list plus the total count, which the results line needs. */
export async function getFilteredTransactions(where: object, take = 300) {
  const [transactions, count] = await Promise.all([
    db.transaction.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take,
      select: TRANSACTION_ROW_SELECT,
    }),
    db.transaction.count({ where }),
  ]);

  return { transactions, count };
}

/**
 * The last day of the Nth financial cycle from now.
 *
 * Horizons are counted in months rather than days because that's how bills
 * arrive: "this month, next month and the month after" is a sentence people
 * say, "the next 92 days" isn't. It also respects a salary-day cycle.
 */
export function horizonForCycles(monthStartDay: number, cycles = 3, from: PlainDate = today()) {
  return cycleRange(addMonths(from, Math.max(1, cycles) - 1), monthStartDay).end;
}

/**
 * What's due — overdue first, then everything scheduled up to `until`. Only
 * unpaid occurrences of active plans; a paused plan stops nagging.
 */
export async function getDueOccurrences(workspaceId: string, until: PlainDate, take = 40) {
  return db.occurrence.findMany({
    where: {
      workspaceId,
      status: "due",
      dueDate: { lte: until },
      plan: { status: "active" },
    },
    orderBy: { dueDate: "asc" },
    take,
    include: {
      plan: {
        select: {
          id: true, title: true, titleAr: true, kind: true, txType: true, currency: true,
          amountMode: true, count: true, downPayment: true,
          category: { select: { name: true, nameAr: true, icon: true, color: true } },
          area: { select: { name: true, nameAr: true, color: true } },
          account: { select: { name: true, nameAr: true, icon: true, color: true } },
        },
      },
    },
  });
}

export type DueOccurrence = Awaited<ReturnType<typeof getDueOccurrences>>[number];

/**
 * Unpaid plan occurrences to show alongside real transactions in the activity
 * list, so a recurring bill or an installment is visible before it's paid
 * rather than only appearing after the fact.
 *
 * How far ahead depends on the plan, not the calendar:
 *
 *  - A **finite** plan (an installment, or a recurring one with an end date or a
 *    count) shows every remaining entry. If you owe fifteen payments you should
 *    be able to see fifteen payments.
 *  - An **open-ended** plan stops at the end of next March, since "forever" has
 *    no natural end and two years of rows would bury real activity.
 *
 * Picking a period in the UI overrides both — `filters.to` caps everything.
 */
export async function getScheduledInRange(
  workspaceId: string,
  filters: {
    from: PlainDate | null;
    to: PlainDate | null;
    type: string | null;
    areaId: string | null;
    categoryId: string | null;
    accountId: string | null;
    q: string | null;
    min: number | null;
    max: number | null;
  },
) {
  // These filters describe recorded transactions, not schedules; rather than
  // guess, show nothing scheduled when they're in play.
  if (filters.q || filters.min != null || filters.max != null) return [];
  if (filters.type === "transfer" || filters.type === "adjustment") return [];

  const nullable = (value: string | null) => (value === "none" ? null : value);

  // Only reached when no period is chosen; a chosen `to` caps everything below.
  const openEndedCeiling = endOfYearPlusQuarter();

  return db.occurrence.findMany({
    where: {
      workspaceId,
      status: "due",
      dueDate: {
        ...(filters.from ? { gte: filters.from } : {}),
        // The user's period always wins, whatever kind of plan it came from.
        ...(filters.to ? { lte: filters.to } : {}),
      },
      // Finite plans are uncapped; open-ended ones stop at the ceiling. Applied
      // as an OR so one query covers both rather than merging two result sets.
      ...(filters.to
        ? {}
        : {
            OR: [
              { plan: { OR: [{ endDate: { not: null } }, { count: { not: null } }] } },
              { dueDate: { lte: openEndedCeiling } },
            ],
          }),
      plan: {
        status: "active",
        ...(filters.type ? { txType: filters.type } : {}),
        ...(filters.areaId ? { areaId: nullable(filters.areaId) } : {}),
        ...(filters.categoryId ? { categoryId: nullable(filters.categoryId) } : {}),
        ...(filters.accountId ? { accountId: filters.accountId } : {}),
      },
    },
    orderBy: { dueDate: "asc" },
    // Generous: a long installment legitimately produces dozens of rows, and
    // silently truncating a schedule is worse than a long list.
    take: 250,
    include: {
      plan: {
        select: {
          id: true, title: true, titleAr: true, kind: true, txType: true, currency: true,
          amountMode: true, count: true, downPayment: true,
          category: { select: { name: true, nameAr: true, icon: true, color: true } },
          area: { select: { name: true, nameAr: true, color: true } },
          account: { select: { name: true, nameAr: true, icon: true, color: true } },
        },
      },
    },
  });
}

/**
 * How many scheduled items are already due or overdue — the badge on the Plans
 * tab. Deliberately excludes anything due later this week: a badge that's
 * always lit stops being a signal.
 */
export async function getDueNowCount(workspaceId: string, from: PlainDate = today()) {
  return db.occurrence.count({
    where: {
      workspaceId,
      status: "due",
      dueDate: { lte: from },
      plan: { status: "active" },
    },
  });
}

/** Same figures for the previous period, used for the "vs last month" line. */
export async function getPreviousPeriodSummary(
  workspaceId: string,
  monthStartDay: number,
  date: PlainDate = today(),
) {
  const { start } = cycleRange(date, monthStartDay);
  return getPeriodSummary(workspaceId, monthStartDay, addDays(start, -1));
}
