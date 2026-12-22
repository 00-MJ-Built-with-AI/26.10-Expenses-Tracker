/**
 * Where the money goes from here.
 *
 * Starts from what's in the accounts today and applies everything with a date
 * on it — bills, installments, planned income, debts either way — on the day it
 * falls. Every other forecast in the app is read off this one walk, so Home,
 * Reports and Overview can never disagree about the same future.
 *
 * Day-to-day spending isn't guessed at. The real figure on any date will be
 * this one less whatever is spent in between.
 */

import { db } from "./db";
import { addDays, addMonths, cycleRange, today, type PlainDate } from "./dates";
import { getAccountBalances } from "./queries";
import { paysFrom } from "./card";

type Tag = { name: string; nameAr: string | null; color: string };

export type JourneyEvent = {
  key: string;
  /** The day it counts from. Anything late counts today: it's owed now. */
  date: PlainDate;
  /** The day it was actually due, when that has passed. */
  lateSince: PlainDate | null;
  kind: "bill" | "debt";
  title: string;
  titleAr: string | null;
  /** Minor units. Negative is money out. */
  amount: number;
  account: (Tag & { shortName: string | null; icon: string }) | null;
  area: Tag | null;
  category?: Tag | null;
  href: string;
  /** Balance once this has happened, debts included. */
  balance: number;
};

export type JourneyMonth = {
  start: PlainDate;
  end: PlainDate;
  /** Money in hand as the month begins. */
  opening: number;
  /** The same, if no debt were paid or collected. */
  openingWithoutDebts: number;
  in: number;
  out: number;
  closing: number;
  events: JourneyEvent[];
};

export type JourneyPoint = { date: PlainDate; balance: number; withoutDebts: number };

export type Journey = {
  today: PlainDate;
  balance: number;
  until: PlainDate;
  months: JourneyMonth[];
  /** The line: one point per day on which something changes, plus both ends. */
  points: JourneyPoint[];
  /** What really happened, leading up to today. */
  past: Array<{ date: PlainDate; balance: number }>;
  runsOutOn: PlainDate | null;
  lowest: { balance: number; date: PlainDate };
  /** Debts nobody put a date on, so they can't be placed on the line. */
  undated: { owe: number; owed: number; count: number };
};

/** One dated movement of money, before it has been placed on the line. */
export type Movement = Omit<JourneyEvent, "balance" | "date" | "lateSince"> & { due: PlainDate };

/**
 * The walk itself: no database, so it can be checked against arithmetic done
 * by hand.
 */
export function walk({
  balance,
  movements,
  from,
  until,
  monthStartDay = 1,
  monthSoFar = { in: 0, out: 0 },
}: {
  balance: number;
  movements: Movement[];
  from: PlainDate;
  until: PlainDate;
  monthStartDay?: number;
  /** Already in and out this month, so its opening figure is the real one. */
  monthSoFar?: { in: number; out: number };
}): Pick<Journey, "months" | "points" | "runsOutOn" | "lowest"> {
  const events = movements
    .filter((movement) => movement.due <= until)
    .map((movement) => ({
      ...movement,
      date: movement.due < from ? from : movement.due,
      lateSince: movement.due < from ? movement.due : null,
    }))
    // Money in before money out on the same day: a salary that lands on the
    // 1st pays the rent on the 1st, and shouldn't show as a day in the red.
    .sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount || a.key.localeCompare(b.key));

  const months: JourneyMonth[] = [];
  const points: JourneyPoint[] = [{ date: from, balance, withoutDebts: balance }];
  let running = balance;
  let withoutDebts = balance;
  let runsOutOn: PlainDate | null = balance < 0 ? from : null;
  let lowest = { balance, date: from };
  let index = 0;

  for (let start = cycleRange(from, monthStartDay).start; start <= until; ) {
    const { end } = cycleRange(start, monthStartDay);
    const first = months.length === 0;
    const month: JourneyMonth = {
      start,
      end,
      opening: first ? balance - monthSoFar.in + monthSoFar.out : running,
      openingWithoutDebts: first ? balance - monthSoFar.in + monthSoFar.out : withoutDebts,
      in: first ? monthSoFar.in : 0,
      out: first ? monthSoFar.out : 0,
      closing: 0,
      events: [],
    };

    while (index < events.length && events[index].date <= end) {
      const { due, ...event } = events[index];
      void due;
      index += 1;

      running += event.amount;
      if (event.kind !== "debt") withoutDebts += event.amount;
      if (event.amount > 0) month.in += event.amount;
      else month.out -= event.amount;
      month.events.push({ ...event, balance: running });

      const last = points[points.length - 1];
      if (last.date === event.date) {
        last.balance = running;
        last.withoutDebts = withoutDebts;
      } else {
        points.push({ date: event.date, balance: running, withoutDebts });
      }

      // Judged at the end of a day, not halfway through its list.
      const dayDone = events[index]?.date !== event.date;
      if (dayDone && running < lowest.balance) lowest = { balance: running, date: event.date };
      if (dayDone && running < 0 && runsOutOn === null) runsOutOn = event.date;
    }

    month.closing = running;
    months.push(month);
    start = addDays(end, 1);
  }

  if (points[points.length - 1].date !== until) points.push({ date: until, balance: running, withoutDebts });
  return { months, points, runsOutOn, lowest };
}

/** How far back the line starts. */
const PAST_MONTHS = 2;

export async function getJourney(
  workspaceId: string,
  monthStartDay: number,
  monthCount = 12,
): Promise<Journey> {
  const now = today();
  const { start: thisMonth } = cycleRange(now, monthStartDay);
  const until = cycleRange(addMonths(thisMonth, Math.max(1, monthCount) - 1), monthStartDay).end;
  const pastFrom = addMonths(thisMonth, -PAST_MONTHS);

  const [accounts, occurrences, debts, recorded] = await Promise.all([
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
  const billEffect = (o: (typeof occurrences)[number]) => {
    const on = o.overrideAccountId ?? o.plan.accountId;
    const signed = o.plan.txType === "income" ? o.plannedAmount : -o.plannedAmount;
    const frees = cards.has(on) && counted.has(on) && o.plan.kind === "installment" ? o.plannedAmount : 0;
    return (counted.has(paysFrom(on, accounts)) ? signed : 0) + frees;
  };

  const movements: Movement[] = occurrences
    .filter((o) => billEffect(o) !== 0)
    .map((o) => ({
      key: o.id,
      due: o.dueDate,
      kind: "bill" as const,
      title: o.plan.title,
      titleAr: o.plan.titleAr,
      amount: billEffect(o),
      account: o.account ?? o.plan.account,
      area: o.area ?? o.plan.area,
      category: o.category ?? o.plan.category,
      href: `/plans/${o.planId}/edit`,
    }));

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
    until,
    // Built as "balance until this day"; the line wants "balance from this day".
    past: past.reverse().map((p, i, all) => (i === 0 ? p : { ...p, date: addDays(all[i - 1].date, 1) })),
    undated,
    ...walk({ balance, movements, from: now, until, monthStartDay, monthSoFar }),
  };
}
