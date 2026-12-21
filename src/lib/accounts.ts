import { db } from "./db";
import { cycleRange, today } from "./dates";
import { getAccountBalances } from "./queries";
import { planProgress } from "./installments";

/**
 * Every account with what is paid from it: which plans, how much of each is
 * left, and what went out this month.
 */
export async function getAccountOverview(workspaceId: string, monthStartDay: number) {
  const { start, end } = cycleRange(today(), monthStartDay);

  const [accounts, plans, spending] = await Promise.all([
    getAccountBalances(workspaceId),
    db.plan.findMany({
      where: { workspaceId, status: { in: ["active", "paused"] } },
      select: {
        id: true, title: true, titleAr: true, kind: true, txType: true, amount: true, currency: true,
        count: true, accountId: true, isSubscription: true,
        area: { select: { name: true, nameAr: true, color: true } },
        category: { select: { icon: true, color: true } },
        occurrences: { select: { status: true, plannedAmount: true, dueDate: true } },
      },
    }),
    db.transaction.groupBy({
      by: ["accountId"],
      where: { workspaceId, type: "expense", date: { gte: start, lte: end } },
      _sum: { amount: true },
    }),
  ]);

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
          remainingCount: progress.remainingCount,
        };
      })
      .sort((a, b) => (a.nextDueDate ?? "9999").localeCompare(b.nextDueDate ?? "9999")),
  }));
}

export type AccountOverview = Awaited<ReturnType<typeof getAccountOverview>>[number];
