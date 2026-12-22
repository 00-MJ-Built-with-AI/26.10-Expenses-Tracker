import { db } from "./db";
import { cycleRange, today } from "./dates";
import { getAccountBalances } from "./queries";
import { planEnd, planProgress } from "./installments";
import { LOOSE_ON_CARD, paysFrom } from "./card";

/** Where a payment on this account really comes from; null if it isn't yours. */
export async function payingAccount(workspaceId: string, accountId: string) {
  const accounts = await db.account.findMany({
    where: { workspaceId },
    orderBy: { sortOrder: "asc" },
    select: { id: true, type: true, currency: true, archived: true, payFromAccountId: true },
  });
  const id = paysFrom(accountId, accounts);
  return accounts.find((account) => account.id === id) ?? null;
}

/**
 * Every account with what is paid from it: which plans, how much of each is
 * left, and what went out this month.
 */
export async function getAccountOverview(workspaceId: string, monthStartDay: number) {
  const { start, end } = cycleRange(today(), monthStartDay);

  const [accounts, plans, spending, loose] = await Promise.all([
    getAccountBalances(workspaceId),
    db.plan.findMany({
      where: { workspaceId, status: { in: ["active", "paused"] } },
      select: {
        id: true, title: true, titleAr: true, kind: true, txType: true, amount: true, currency: true,
        count: true, endDate: true, accountId: true, isSubscription: true,
        area: { select: { name: true, nameAr: true, color: true } },
        category: { select: { name: true, nameAr: true, icon: true, color: true } },
        occurrences: { select: { status: true, plannedAmount: true, dueDate: true } },
      },
    }),
    db.transaction.groupBy({
      by: ["accountId"],
      where: { workspaceId, type: "expense", date: { gte: start, lte: end } },
      _sum: { amount: true },
    }),
    db.transaction.groupBy({
      by: ["accountId"],
      where: { workspaceId, ...LOOSE_ON_CARD },
      _count: { _all: true },
    }),
  ]);

  const outsidePlans = new Map(loose.map((row) => [row.accountId, row._count._all]));
  const spent = new Map(spending.map((row) => [row.accountId, row._sum.amount ?? 0]));

  return accounts.map((account) => ({
    id: account.id,
    name: account.name,
    nameAr: account.nameAr,
    shortName: account.shortName,
    type: account.type,
    currency: account.currency,
    icon: account.icon,
    color: account.color,
    openingBalance: account.openingBalance,
    creditLimit: account.creditLimit,
    statementDay: account.statementDay,
    dueDay: account.dueDay,
    payFromAccountId: account.payFromAccountId,
    payFrom: accounts.find((other) => other.id === paysFrom(account.id, accounts) && other.id !== account.id) ?? null,
    outsidePlans: outsidePlans.get(account.id) ?? 0,
    includeInTotals: account.includeInTotals,
    archived: account.archived,
    balance: account.balance,
    spentThisCycle: spent.get(account.id) ?? 0,
    plans: plans
      .filter((plan) => plan.accountId === account.id)
      .map(({ occurrences, accountId, ...plan }) => {
        void accountId;
        const progress = planProgress(occurrences);
        return {
          ...plan,
          nextDueDate: progress.nextDueDate,
          remainingAmount: progress.remainingAmount,
          end: planEnd(plan, occurrences),
        };
      })
      .sort((a, b) => (a.nextDueDate ?? "9999").localeCompare(b.nextDueDate ?? "9999")),
  }));
}

export type AccountOverview = Awaited<ReturnType<typeof getAccountOverview>>[number];
