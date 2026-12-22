/**
 * Where the money goes from here.
 *
 * Starts from what's in the accounts today and applies everything with a date
 * on it — bills, installments, planned income, debts either way — on the day it
 * falls. Every other forecast in the app is read off this one walk, so Home,
 * Reports and Overview can never disagree about the same future.
 *
 * Day-to-day spending counts only as the monthly figure you give it. Left at
 * zero, the real balance on any date will be this one less whatever is spent in
 * between.
 */

import { db } from "./db";
import { addDays, addMonths, cycleRange, today } from "./dates";
import { getAccountBalances, getPlanSpans } from "./queries";
import { paysFrom } from "./card";
import { toMinor } from "./money";
import { generateOccurrences } from "./recurrence";
import { ruleFromPlan } from "./plans/service";
import { buildJourney, lastDay, type Journey, type JourneyBase, type Movement } from "./journey-walk";

/** How far back the line starts. */
const PAST_MONTHS = 2;

export async function getJourney(workspaceId: string, monthStartDay: number, months = 12): Promise<Journey> {
  return buildJourney(await getJourneyBase(workspaceId, monthStartDay, months), months);
}

/** What's in hand and every dated movement from here, for a look ahead of up to `months`. */
export async function getJourneyBase(
  workspaceId: string,
  monthStartDay: number,
  months: number,
): Promise<JourneyBase> {
  const now = today();
  const { start: thisMonth } = cycleRange(now, monthStartDay);
  const until = lastDay(now, monthStartDay, months);
  const pastFrom = addMonths(thisMonth, -PAST_MONTHS);

  const [accounts, occurrences, debts, recorded, openEnded, { everydaySpending, currency }] = await Promise.all([
    getAccountBalances(workspaceId, { includeArchived: true }),
    db.occurrence.findMany({
      where: { workspaceId, status: "due", dueDate: { lte: until }, plan: { status: "active" } },
      include: {
        account: { select: { name: true, nameAr: true, shortName: true, icon: true, color: true } },
        area: { select: { name: true, nameAr: true, color: true } },
        category: { select: { name: true, nameAr: true, color: true } },
        plan: {
          include: {
            account: { select: { name: true, nameAr: true, shortName: true, icon: true, color: true } },
            area: { select: { name: true, nameAr: true, color: true } },
            category: { select: { name: true, nameAr: true, color: true } },
          },
        },
      },
    }),
    db.debtEntry.findMany({
      where: { workspaceId },
      include: {
        person: { select: { name: true } },
        account: { select: { name: true, nameAr: true, shortName: true, icon: true, color: true } },
        area: { select: { name: true, nameAr: true, color: true } },
      },
    }),
    db.transaction.findMany({
      where: { workspaceId, date: { gte: pastFrom } },
      select: { type: true, date: true, amount: true, accountId: true, toAccountId: true },
      orderBy: { date: "desc" },
    }),
    db.plan.findMany({
      where: { workspaceId, status: "active", kind: "recurring", endDate: null, count: null },
      include: {
        account: { select: { name: true, nameAr: true, shortName: true, icon: true, color: true } },
        area: { select: { name: true, nameAr: true, color: true } },
        category: { select: { name: true, nameAr: true, color: true } },
        occurrences: { select: { dueDate: true }, orderBy: { dueDate: "desc" }, take: 1 },
      },
    }),
    db.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { everydaySpending: true, currency: true } }),
  ]);

  // Exactly the accounts Home adds up, so the line starts at Home's total.
  const counted = new Set(accounts.filter((a) => a.includeInTotals && !a.archived).map((a) => a.id));
  const balance = accounts.filter((a) => counted.has(a.id)).reduce((sum, a) => sum + a.balance, 0);

  const cards = new Set(accounts.filter((a) => a.type === "card").map((a) => a.id));

  /**
   * What paying a bill does to the counted total. One on a card leaves the
   * account that pays the card; if that card's debt is counted too, the debt
   * shrinks by as much and the total doesn't move.
   */
  const billEffect = (plan: { txType: string; kind: string }, on: string, amount: number) => {
    const signed = plan.txType === "income" ? amount : -amount;
    const frees = cards.has(on) && counted.has(on) && plan.kind === "installment" ? amount : 0;
    return (counted.has(paysFrom(on, accounts)) ? signed : 0) + frees;
  };

  const spans = await getPlanSpans(occurrences.map((o) => o.planId));

  const movements: Movement[] = occurrences
    .map((o) => ({
      key: o.id,
      due: o.dueDate,
      kind: "bill" as const,
      title: o.plan.title,
      titleAr: o.plan.titleAr,
      amount: billEffect(o.plan, o.overrideAccountId ?? o.plan.accountId, o.plannedAmount),
      account: o.account ?? o.plan.account,
      area: o.area ?? o.plan.area,
      category: o.category ?? o.plan.category,
      span: spans.get(o.id) ?? null,
      href: `/plans/${o.planId}/edit`,
    }));

  // A bill with no end only has rows two years ahead. Past the last of them its
  // rule says when it falls, so nothing has to be stored just to look further.
  for (const plan of openEnded) {
    const from = plan.occurrences[0] ? addDays(plan.occurrences[0].dueDate, 1) : now;
    for (const due of generateOccurrences(ruleFromPlan(plan), { from, until })) {
      movements.push({
        key: `${plan.id}:${due}`,
        due,
        kind: "bill",
        title: plan.title,
        titleAr: plan.titleAr,
        amount: billEffect(plan, plan.accountId, plan.amount),
        account: plan.account,
        area: plan.area,
        category: plan.category,
        span: { forever: true, place: 0, of: 0, after: 0, last: null },
        href: `/plans/${plan.id}/edit`,
      });
    }
  }

  const undated = { owe: 0, owed: 0, count: 0 };
  for (const debt of debts) {
    const left = debt.amount - debt.settledAmount;
    if (left <= 0) continue;
    if (!debt.dueDate) {
      undated.count += 1;
      if (debt.direction === "lent") undated.owed += left;
      else undated.owe += left;
      continue;
    }
    const title = [debt.person.name, debt.note].filter(Boolean).join(" · ");
    movements.push({
      key: debt.id,
      due: debt.dueDate,
      kind: "debt",
      title,
      titleAr: null,
      amount: debt.direction === "lent" ? left : -left,
      account: debt.account,
      area: debt.area,
      href: "/debts",
    });
  }

  /** What an entry did to the counted total. Between two of your own: nothing. */
  const effect = (tx: (typeof recorded)[number]) => {
    const incoming = tx.type === "income" || tx.type === "adjustment";
    const has = (id: string) => counted.has(id) && !cards.has(id);
    const own = has(tx.accountId) ? (incoming ? tx.amount : -tx.amount) : 0;
    const other = tx.type === "transfer" && tx.toAccountId && has(tx.toAccountId) ? tx.amount : 0;
    return own + other;
  };

  const monthSoFar = { in: 0, out: 0 };
  // Walk backwards from today's balance, taking each entry off again.
  const past: Journey["past"] = [{ date: now, balance }];
  let behind = balance;
  for (const tx of recorded) {
    const change = effect(tx);
    if (tx.date >= thisMonth) {
      if (change > 0) monthSoFar.in += change;
      else monthSoFar.out -= change;
    }
    behind -= change;
    const day = tx.date > now ? now : addDays(tx.date, -1);
    const last = past[past.length - 1];
    if (last.date === day) last.balance = behind;
    else past.push({ date: day, balance: behind });
  }
  past[0].balance = balance;
  if (past[past.length - 1].date > pastFrom) past.push({ date: pastFrom, balance: behind });

  return {
    today: now,
    balance,
    everyday: everydaySpending,
    monthStartDay,
    unit: toMinor(1, currency),
    monthSoFar,
    movements: movements.filter((movement) => movement.amount !== 0),
    // Built as "balance until this day"; the line wants "balance from this day".
    past: past.reverse().map((p, i, all) => (i === 0 ? p : { ...p, date: addDays(all[i - 1].date, 1) })),
    undated,
  };
}

/** Fewer entries than this say nothing about a normal month. */
const ENOUGH = 10;

/**
 * What a normal month of day-to-day spending has cost lately: up to three
 * finished months, starting from the first one with anything in it. Plans and
 * debts are already on the line by themselves. An entry with no category, name
 * or note is a balance being corrected, not shopping.
 */
export async function getEverydayAverage(
  workspaceId: string,
  monthStartDay: number,
): Promise<{ amount: number; months: number } | null> {
  const { start: thisMonth } = cycleRange(today(), monthStartDay);
  const from = cycleRange(addMonths(thisMonth, -3), monthStartDay).start;
  const entries = await db.transaction.findMany({
    where: {
      workspaceId, type: "expense", planId: null, debtId: null, date: { gte: from, lt: thisMonth },
      account: { type: { not: "card" } },
      OR: [{ categoryId: { not: null } }, { payee: { not: null } }, { note: { not: null } }],
    },
    select: { date: true, baseAmount: true },
    orderBy: { date: "asc" },
  });
  if (entries.length < ENOUGH) return null;

  let months = 0;
  for (let { start } = cycleRange(entries[0].date, monthStartDay); start < thisMonth; months += 1) {
    start = addDays(cycleRange(start, monthStartDay).end, 1);
  }
  return { amount: Math.round(entries.reduce((sum, entry) => sum + entry.baseAmount, 0) / months), months };
}
