import { db } from "./db";
import {
  addDays,
  addMonths,
  cycleRange,
  endOfYearPlusQuarter,
  today,
  type PlainDate,
} from "./dates";
import { cardBalance, LOOSE_ON_CARD } from "./card";
import { planSpans, type PlanSpan } from "./installments";

/** Everything the quick-add sheet needs to render without a second round trip. */
export type PickerData = Awaited<ReturnType<typeof getPickerData>>;

export async function getPickerData(workspaceId: string) {
  const [accounts, areas, categories, templates, lastExpense, lastIncome, workspace, people] = await Promise.all([
    db.account.findMany({
      where: { workspaceId, archived: false },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true, name: true, nameAr: true, shortName: true, type: true, currency: true,
        icon: true, color: true, creditLimit: true, payFromAccountId: true,
      },
    }),
    db.area.findMany({
      where: { workspaceId, archived: false },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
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
    db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { defaultAreaId: true } }),
    db.person.findMany({
      where: { workspaceId, archived: false },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true },
    }),
  ]);

  // A chosen default beats "same as last time" — but only while that area
  // still exists and hasn't been archived.
  const defaultArea = areas.find((area) => area.id === workspace.defaultAreaId)?.id;

  return {
    accounts,
    areas,
    categories,
    templates,
    people,
    defaults: {
      expense: {
        accountId: lastExpense?.accountId ?? accounts[0]?.id ?? null,
        areaId: defaultArea ?? lastExpense?.areaId ?? areas[0]?.id ?? null,
        categoryId: lastExpense?.categoryId ?? null,
      },
      income: {
        accountId: lastIncome?.accountId ?? accounts[0]?.id ?? null,
        areaId: defaultArea ?? lastIncome?.areaId ?? areas[0]?.id ?? null,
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
 *
 * A credit card is different: its balance is minus what's still to pay on the
 * installments inside it, so paying a month frees that much of the limit.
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

  const [transferIn, stillToPay] = await Promise.all([
    db.transaction.groupBy({
      by: ["toAccountId"],
      where: { workspaceId, type: "transfer", toAccountId: { not: null } },
      _sum: { amount: true },
    }),
    db.occurrence.findMany({
      where: {
        workspaceId,
        status: "due",
        plan: { kind: "installment", status: { in: ["active", "paused"] } },
      },
      select: { plannedAmount: true, overrideAccountId: true, plan: { select: { accountId: true } } },
    }),
  ]);

  const onPlans = new Map<string, number>();
  for (const { plannedAmount, overrideAccountId, plan } of stillToPay) {
    const id = overrideAccountId ?? plan.accountId;
    onPlans.set(id, (onPlans.get(id) ?? 0) + plannedAmount);
  }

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
    balance:
      account.type === "card"
        ? cardBalance(account.openingBalance, onPlans.get(account.id) ?? 0)
        : account.openingBalance + (inn.get(account.id) ?? 0) - (out.get(account.id) ?? 0),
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
    where: {
      workspaceId,
      date: { gte: start, lte: end },
      type: { in: ["expense", "income"] },
      NOT: LOOSE_ON_CARD,
    },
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
  account: { select: { id: true, name: true, nameAr: true, shortName: true, icon: true, color: true, type: true } },
  toAccount: { select: { name: true, nameAr: true, shortName: true } },
  category: { select: { id: true, name: true, nameAr: true, icon: true, color: true } },
  area: { select: { id: true, name: true, nameAr: true, color: true } },
  attachments: { select: { id: true, fileName: true, mimeType: true } },
  // A transaction born from a plan should say so: "Piano", not "Expense".
  plan: {
    select: {
      title: true, titleAr: true, kind: true, count: true, downPayment: true,
      // Which card the payment freed up, when the plan sits on one.
      account: { select: { id: true, name: true, nameAr: true, shortName: true, type: true } },
    },
  },
  // The slot it settled, so the row can show what it was DUE on next to what it
  // was actually PAID on.
  occurrence: { select: { id: true, dueDate: true } },
} as const;

/** Where every entry of these plans sits, and when the plan it belongs to ends. */
export async function getPlanSpans(planIds: Array<string | null>): Promise<Map<string, PlanSpan>> {
  const ids = [...new Set(planIds.filter((id): id is string => id !== null))];
  if (ids.length === 0) return new Map();
  const plans = await db.plan.findMany({
    where: { id: { in: ids } },
    select: {
      kind: true, endDate: true, count: true,
      occurrences: { select: { id: true, seq: true, status: true, dueDate: true } },
    },
  });
  return new Map(plans.flatMap((plan) => [...planSpans(plan, plan.occurrences)]));
}

async function withSpan<T extends { id: string; planId: string }>(occurrences: T[]) {
  const spans = await getPlanSpans(occurrences.map((o) => o.planId));
  return occurrences.map((o) => ({ ...o, span: spans.get(o.id) ?? null }));
}

/** Recorded entries only need to know which payment of the plan they were. */
async function withPlace<T extends { planId: string | null; occurrence: { id: string; dueDate: string } | null }>(rows: T[]) {
  const spans = await getPlanSpans(rows.map((row) => row.planId));
  return rows.map((row) => ({
    ...row,
    occurrence: row.occurrence && { ...row.occurrence, place: spans.get(row.occurrence.id)?.place ?? null },
  }));
}

export async function getRecentTransactions(workspaceId: string, take = 15) {
  return withPlace(await db.transaction.findMany({
    where: { workspaceId },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take,
    select: TRANSACTION_ROW_SELECT,
  }));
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

  return { transactions: await withPlace(transactions), count };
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
  return withSpan(await db.occurrence.findMany({
    where: {
      workspaceId,
      status: "due",
      dueDate: { lte: until },
      plan: { status: "active" },
    },
    orderBy: { dueDate: "asc" },
    take,
    include: {
      // Set only when this one entry was moved to another card or area.
      account: { select: { id: true, name: true, nameAr: true, shortName: true, icon: true, color: true } },
      area: { select: { id: true, name: true, nameAr: true, color: true } },
      category: { select: { id: true, name: true, nameAr: true, icon: true, color: true } },
      plan: {
        select: {
          id: true, title: true, titleAr: true, kind: true, txType: true, currency: true,
          amountMode: true, count: true, downPayment: true,
          category: { select: { id: true, name: true, nameAr: true, icon: true, color: true } },
          area: { select: { id: true, name: true, nameAr: true, color: true } },
          account: { select: { id: true, name: true, nameAr: true, shortName: true, icon: true, color: true } },
        },
      },
    },
  }));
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
  if (filters.type === "transfer" || filters.type === "adjustment") return [];

  const nullable = (value: string) => (value === "none" ? null : value);

  // One entry can be moved to another card or area without its plan moving, and
  // then it's the entry's own value that counts.
  const conditions: object[] = [];
  if (filters.accountId) {
    conditions.push({
      OR: [
        { overrideAccountId: filters.accountId },
        { overrideAccountId: null, plan: { accountId: filters.accountId } },
      ],
    });
  }
  for (const [value, own, field] of [
    [filters.areaId, "overrideAreaId", "areaId"],
    [filters.categoryId, "overrideCategoryId", "categoryId"],
  ] as const) {
    if (!value) continue;
    const wanted = nullable(value);
    const inherited = { [own]: null, plan: { [field]: wanted } };
    conditions.push(wanted === null ? inherited : { OR: [{ [own]: wanted }, inherited] });
  }
  if (filters.q) {
    const has = { contains: filters.q };
    conditions.push({
      OR: [
        { overridePayee: has },
        { overrideNote: has },
        {
          plan: {
            OR: [
              { title: has }, { titleAr: has }, { payee: has }, { note: has },
              { category: { OR: [{ name: has }, { nameAr: has }] } },
            ],
          },
        },
      ],
    });
  }

  // Only reached when no period is chosen; a chosen `to` caps everything below.
  const openEndedCeiling = endOfYearPlusQuarter();

  return withSpan(await db.occurrence.findMany({
    where: {
      workspaceId,
      status: "due",
      AND: conditions,
      ...(filters.min != null || filters.max != null
        ? {
            plannedAmount: {
              ...(filters.min != null ? { gte: filters.min } : {}),
              ...(filters.max != null ? { lte: filters.max } : {}),
            },
          }
        : {}),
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
      },
    },
    orderBy: { dueDate: "asc" },
    // Generous: a long installment legitimately produces dozens of rows, and
    // silently truncating a schedule is worse than a long list.
    take: 1000,
    include: {
      // Set only when this one entry was moved to another card or area.
      account: { select: { id: true, name: true, nameAr: true, shortName: true, icon: true, color: true } },
      area: { select: { id: true, name: true, nameAr: true, color: true } },
      category: { select: { id: true, name: true, nameAr: true, icon: true, color: true } },
      plan: {
        select: {
          id: true, title: true, titleAr: true, kind: true, txType: true, currency: true,
          amountMode: true, count: true, downPayment: true,
          category: { select: { id: true, name: true, nameAr: true, icon: true, color: true } },
          area: { select: { id: true, name: true, nameAr: true, color: true } },
          account: { select: { id: true, name: true, nameAr: true, shortName: true, icon: true, color: true } },
        },
      },
    },
  }));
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

/**
 * Debts still open, soonest first, with the ones nobody dated at the end.
 *
 * Takes the same filters as Activity so a debt can sit in that list beside the
 * bills. A debt has no category, so filtering by one leaves debts out.
 */
export async function getOpenDebts(
  workspaceId: string,
  filters: Partial<{
    from: PlainDate | null;
    to: PlainDate | null;
    type: string | null;
    areaId: string | null;
    categoryId: string | null;
    accountId: string | null;
    q: string | null;
    min: number | null;
    max: number | null;
  }> = {},
) {
  if (filters.categoryId && filters.categoryId !== "none") return [];
  if (filters.type === "transfer" || filters.type === "adjustment") return [];

  const debts = await db.debtEntry.findMany({
    where: {
      workspaceId,
      person: { archived: false },
      ...(filters.type ? { direction: filters.type === "income" ? "lent" : "borrowed" } : {}),
      ...(filters.areaId ? { areaId: filters.areaId === "none" ? null : filters.areaId } : {}),
      ...(filters.accountId ? { accountId: filters.accountId } : {}),
      ...(filters.q ? { OR: [{ note: { contains: filters.q } }, { person: { name: { contains: filters.q } } }] } : {}),
      ...(filters.from || filters.to
        ? { dueDate: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lte: filters.to } : {}) } }
        : {}),
    },
    select: DEBT_SELECT,
  });

  return debts
    .filter((debt) => {
      const left = debt.amount - debt.settledAmount;
      return left > 0 && left >= (filters.min ?? 0) && left <= (filters.max ?? Infinity);
    })
    .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.date.localeCompare(b.date));
}

export const DEBT_SELECT = {
  id: true, personId: true, direction: true, amount: true, settledAmount: true,
  currency: true, date: true, dueDate: true, settledDate: true, note: true,
  accountId: true, areaId: true, sortOrder: true,
  person: { select: { name: true } },
  account: { select: { id: true, name: true, nameAr: true, shortName: true, icon: true, color: true } },
  area: { select: { id: true, name: true, nameAr: true, color: true } },
} as const;

export type DebtRecord = Awaited<ReturnType<typeof getOpenDebts>>[number];

/** Debts due today or late, for the badge on the menu. */
export async function getDebtsDueCount(workspaceId: string, on: PlainDate = today()) {
  return (await getOpenDebts(workspaceId, { to: on })).length;
}
