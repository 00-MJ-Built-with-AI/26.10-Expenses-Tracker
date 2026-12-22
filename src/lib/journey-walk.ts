/**
 * The walk through the days ahead, on its own: no database, so the browser can
 * rerun it as you type, and it can be checked against arithmetic done by hand.
 */

import { addDays, addMonths, cycleRange, daysBetween, max, monthWithAnchorDay, parts, type PlainDate } from "./dates";

import { splitEvenly } from "./money";
import type { PlanSpan } from "./installments";

type Tag = { name: string; nameAr: string | null; color: string };

export type JourneyEvent = {
  key: string;
  /** The day it counts from. Anything late counts today: it's owed now. */
  date: PlainDate;
  /** The day it was actually due, when that has passed. */
  lateSince: PlainDate | null;
  /**
   * "test" is money that isn't real: the income or purchase being tried out on
   * Overview. "everyday" is the monthly estimate for groceries and the like.
   */
  kind: "bill" | "debt" | "test" | "everyday";
  title: string;
  titleAr: string | null;
  /** Minor units. Negative is money out. */
  amount: number;
  account: (Tag & { shortName: string | null; icon: string }) | null;
  area: Tag | null;
  category?: Tag | null;
  /** Which payment of its plan this is, and when that plan ends. */
  span?: PlanSpan | null;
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
  /** What a month of day-to-day spending is taken to cost. 0 = not counted. */
  everyday: number;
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

/** The longest look ahead on offer. */
export const MAX_MONTHS = 48;

/** Everything a journey is worked out from, before choosing how far to look. */
export type JourneyBase = Pick<Journey, "today" | "balance" | "everyday" | "past" | "undated"> & {
  movements: Movement[];
  monthSoFar: { in: number; out: number };
  monthStartDay: number;
  /** One whole unit of the currency, in minor units: 1000 for JOD. */
  unit: number;
};

/** Last day of a look ahead of so many months, this one included. */
export function lastDay(from: PlainDate, monthStartDay: number, months: number): PlainDate {
  const { start } = cycleRange(from, monthStartDay);
  return cycleRange(addMonths(start, Math.max(1, months) - 1), monthStartDay).end;
}

export function buildJourney(base: JourneyBase, months: number, extra: Movement[] = []): Journey {
  const { today, balance, everyday, past, undated, movements, monthSoFar, monthStartDay, unit } = base;
  const until = lastDay(today, monthStartDay, months);
  const all = [...movements, ...everydayMovements(everyday, today, until, monthStartDay, unit), ...extra];
  return {
    today, balance, everyday, past, undated, until,
    ...walk({ balance, movements: all, from: today, until, monthStartDay, monthSoFar }),
  };
}

/**
 * Day-to-day spending, taken off about once a week rather than in one lump, so
 * the day the money runs out isn't thrown off by up to a month. Each month adds
 * up to exactly `monthly`; the current one only pays for the days it has left.
 */
export function everydayMovements(
  monthly: number,
  from: PlainDate,
  until: PlainDate,
  monthStartDay: number,
  unit = 1,
): Movement[] {
  if (monthly <= 0) return [];
  const out: Movement[] = [];
  for (let { start } = cycleRange(from, monthStartDay); start <= until; ) {
    const { end } = cycleRange(start, monthStartDay);
    const length = daysBetween(start, end) + 1;
    // Today's shopping is already in the balance, or about to be.
    const before = start <= from ? daysBetween(start, from) + 1 : 0;
    // In whole units: an estimate with fils on it only looks exact.
    const cost = (day: number) => (day === length ? monthly : Math.round((monthly * day) / length / unit) * unit);
    let paid = cost(before);
    for (const day of [7, 14, 21, length]) {
      if (day <= before) continue;
      const due = addDays(start, day - 1);
      out.push({
        key: `everyday:${due}`, due, kind: "everyday", title: "Everyday spending", titleAr: "مصاريف يومية",
        amount: paid - cost(day), account: null, area: null, href: "",
      });
      paid = cost(day);
    }
    start = addDays(end, 1);
  }
  return out;
}

/** Something you might buy: all at once, or in equal months from `first`. */
export function purchaseMovements(
  { price, parts: count, first }: { price: number; parts: number; first: PlainDate },
  from: PlainDate,
  title: string,
): Movement[] {
  if (price <= 0) return [];
  const start = max(first, from);
  const amounts = splitEvenly(price, count);
  return monthlyDates(parts(start).day, start, addMonths(start, count - 1)).map((due, i) => ({
    key: `buy:${i}`, due, kind: "test", title: count > 1 ? `${title} ${i + 1}/${count}` : title, titleAr: null,
    amount: -amounts[i],
    account: null, area: null, href: "",
  }));
}

/** The same day of every month from `from` to `until`; the 31st falls on the last day of a shorter month. */
export function monthlyDates(day: number, from: PlainDate, until: PlainDate): PlainDate[] {
  const out: PlainDate[] = [];
  let { year, month } = parts(from);
  for (;;) {
    const date = monthWithAnchorDay(year, month, day)!;
    if (date > until) return out;
    if (date >= from) out.push(date);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
}

/**
 * The smallest amount that, paid on each of these dates, keeps the balance from
 * ever ending a day below zero. `shortOn` is a day that goes under before the
 * first payment, which no amount can fix.
 */
export function neededPerPayment(
  points: Array<Pick<JourneyPoint, "date" | "balance">>,
  payDates: PlainDate[],
): { amount: number; shortOn: PlainDate | null } {
  let amount = 0;
  let shortOn: PlainDate | null = null;
  let paid = 0;
  let balance = 0;
  let index = 0;
  const last = points.at(-1)?.date ?? "";
  const days = [...new Set([...points.map((p) => p.date), ...payDates.filter((d) => d <= last)])].sort();

  for (const day of days) {
    if (points[index]?.date === day) balance = points[index++].balance;
    while (paid < payDates.length && payDates[paid] <= day) paid += 1;
    if (balance >= 0) continue;
    if (paid === 0) shortOn ??= day;
    else amount = Math.max(amount, Math.ceil(-balance / paid));
  }
  return { amount, shortOn };
}
