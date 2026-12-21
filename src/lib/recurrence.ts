/**
 * Recurrence engine.
 *
 * Turns a stored rule into the list of dates it produces. Pure functions, no
 * database — so the forecast, the due list and the "what will this look like?"
 * preview in the plan editor all read from the same source of truth.
 *
 * The one subtlety worth knowing: a monthly series keeps its ANCHOR DAY rather
 * than walking forward from the last date. A bill anchored on the 31st lands on
 * 31 Jan, 28 Feb, 31 Mar — it does not get permanently stuck on the 28th, which
 * is what naive "add one month" implementations do.
 */

import type { EndOfMonthPolicy, Frequency } from "./enums";
import {
  addDays,
  daysInMonth,
  isPlainDate,
  monthWithAnchorDay,
  parts,
  plainDate,
  weekday,
  type PlainDate,
} from "./dates";

export type RecurrenceRule = {
  freq: Frequency;
  /** Every N periods. interval 2 + weekly = every two weeks. */
  interval: number;
  /** Days of the month for `monthly` / `monthly_days`, e.g. [1, 15]. */
  byMonthDays?: number[] | null;
  /** Weekdays for `weekly`, 0 = Sunday. */
  byWeekdays?: number[] | null;
  endOfMonthPolicy?: EndOfMonthPolicy;
  startDate: PlainDate;
  /** Inclusive last date. Null = open ended. */
  endDate?: string | null;
  /** Hard limit on how many occurrences the series ever produces. */
  count?: number | null;
};

export type GenerateOptions = {
  /** Stop at this date (inclusive). Required in practice for open-ended rules. */
  until?: PlainDate;
  /** Ignore occurrences before this date (they are still counted for `count`). */
  from?: PlainDate;
  /** Safety valve. */
  limit?: number;
};

/** Absolute ceiling so a malformed rule can never spin forever. */
const HARD_LIMIT = 2000;

/** Parse the JSON columns on Plan into number arrays, tolerating bad data. */
export function parseDayList(json: string | null | undefined): number[] | null {
  if (!json) return null;
  try {
    const value = JSON.parse(json);
    if (!Array.isArray(value)) return null;
    const days = value.map(Number).filter((n) => Number.isInteger(n));
    return days.length ? [...new Set(days)].sort((a, b) => a - b) : null;
  } catch {
    return null;
  }
}

export function serializeDayList(days: number[] | null | undefined): string | null {
  if (!days || days.length === 0) return null;
  return JSON.stringify([...new Set(days)].sort((a, b) => a - b));
}

/**
 * All dates the rule produces, in ascending order.
 *
 * `count` is counted from the very first occurrence of the series, not from
 * `options.from` — otherwise paging through a finite installment plan would
 * keep resurrecting instalments that were already paid.
 */
export function generateOccurrences(rule: RecurrenceRule, options: GenerateOptions = {}): PlainDate[] {
  if (!isPlainDate(rule.startDate)) return [];

  const interval = Math.max(1, Math.floor(rule.interval || 1));
  const policy: EndOfMonthPolicy = rule.endOfMonthPolicy ?? "clamp";
  const endDate = rule.endDate && isPlainDate(rule.endDate) ? rule.endDate : null;
  const maxCount = rule.count && rule.count > 0 ? rule.count : null;
  const limit = Math.min(options.limit ?? HARD_LIMIT, HARD_LIMIT);
  const until = options.until ?? null;

  const dates: PlainDate[] = [];
  let produced = 0;

  const accept = (date: PlainDate): "stop" | "continue" => {
    if (date < rule.startDate) return "continue";
    if (endDate && date > endDate) return "stop";
    if (until && date > until) return "stop";

    produced += 1;
    if (!options.from || date >= options.from) dates.push(date);
    if (maxCount && produced >= maxCount) return "stop";
    if (dates.length >= limit) return "stop";
    return "continue";
  };

  if (rule.freq === "weekly") {
    generateWeekly(rule, interval, accept, limit);
  } else {
    generateMonthly(rule, interval, policy, accept, limit);
  }

  return dates;
}

function generateWeekly(
  rule: RecurrenceRule,
  interval: number,
  accept: (d: PlainDate) => "stop" | "continue",
  limit: number,
) {
  const weekdays = rule.byWeekdays?.length
    ? [...new Set(rule.byWeekdays)].sort((a, b) => a - b)
    : [weekday(rule.startDate)];

  // Anchor on the Sunday of the start date's week, so "every 2 weeks" counts
  // whole weeks rather than drifting with whichever weekday was picked first.
  let cursor = addDays(rule.startDate, -weekday(rule.startDate));

  for (let guard = 0; guard < limit * 2; guard += 1) {
    for (const day of weekdays) {
      const date = addDays(cursor, day);
      if (date < rule.startDate) continue;
      if (accept(date) === "stop") return;
    }
    cursor = addDays(cursor, 7 * interval);
  }
}

function generateMonthly(
  rule: RecurrenceRule,
  interval: number,
  policy: EndOfMonthPolicy,
  accept: (d: PlainDate) => "stop" | "continue",
  limit: number,
) {
  const start = parts(rule.startDate);
  const monthStep = rule.freq === "yearly" ? interval * 12 : interval;

  // `monthly_days` fires on several days per month; plain `monthly` and
  // `yearly` fire on the start date's own day, kept as the anchor.
  const days =
    rule.freq === "monthly_days" && rule.byMonthDays?.length
      ? [...new Set(rule.byMonthDays)].sort((a, b) => a - b)
      : [rule.byMonthDays?.[0] ?? start.day];

  let year = start.year;
  let month = start.month;

  for (let guard = 0; guard < limit * 2; guard += 1) {
    for (const day of days) {
      const date =
        day >= 29
          ? monthWithAnchorDay(year, month, day, policy)
          : plainDate(year, month, Math.min(day, daysInMonth(year, month)));

      if (!date) continue; // "skip" policy: this month has no such day
      if (date < rule.startDate) continue;
      if (accept(date) === "stop") return;
    }

    const total = year * 12 + (month - 1) + monthStep;
    year = Math.floor(total / 12);
    month = (total % 12) + 1;
  }
}

/**
 * Roughly how many times a year a rule comes round.
 *
 * Used to put a monthly and a yearly figure on a set of subscriptions whose
 * cadences differ — a 60/year domain and a 5/month streaming plan only become
 * comparable once both are expressed per year. Approximate by design: 52 weeks
 * rather than 365.25/7, because this answers "what are these costing me", not
 * "what will clear the account on the 3rd".
 */
export function occurrencesPerYear(rule: Pick<RecurrenceRule, "freq" | "interval" | "byMonthDays">): number {
  const interval = Math.max(1, Math.floor(rule.interval || 1));

  switch (rule.freq) {
    case "weekly":
      return 52 / interval;
    case "yearly":
      return 1 / interval;
    case "monthly_days":
      return 12 * Math.max(1, rule.byMonthDays?.length ?? 1);
    default:
      return 12 / interval;
  }
}

/** The next date the rule produces strictly after `after`. */
export function nextOccurrenceAfter(
  rule: RecurrenceRule,
  after: PlainDate,
  horizon: PlainDate,
): PlainDate | null {
  const dates = generateOccurrences(rule, { from: addDays(after, 1), until: horizon, limit: 1 });
  return dates[0] ?? null;
}

/** How many occurrences a finite rule will ever produce, or null if open ended. */
export function totalOccurrences(rule: RecurrenceRule): number | null {
  if (rule.count && rule.count > 0) return rule.count;
  if (!rule.endDate) return null;
  return generateOccurrences(rule, { until: rule.endDate }).length;
}

/**
 * Human-readable summary of a rule — "Monthly on the 5th", "Every 2 weeks on
 * Friday". Shown under the title in plan lists so the schedule is legible
 * without opening the editor.
 */
export function describeRule(rule: RecurrenceRule, locale = "en"): string {
  const ar = locale === "ar";
  const interval = Math.max(1, rule.interval || 1);
  const ordinal = (n: number) => (ar ? String(n) : englishOrdinal(n));

  const weekdayName = (day: number) => {
    const base = new Date(2024, 0, 7 + day); // 7 Jan 2024 was a Sunday
    return new Intl.DateTimeFormat(ar ? "ar-JO" : "en-US", { weekday: "long" }).format(base);
  };

  switch (rule.freq) {
    case "weekly": {
      const days = (rule.byWeekdays?.length ? rule.byWeekdays : [weekday(rule.startDate)])
        .map(weekdayName)
        .join(ar ? "، " : ", ");
      if (interval === 1) return ar ? `أسبوعياً يوم ${days}` : `Weekly on ${days}`;
      return ar ? `كل ${interval} أسابيع يوم ${days}` : `Every ${interval} weeks on ${days}`;
    }
    case "monthly_days": {
      const days = (rule.byMonthDays ?? []).map(ordinal).join(ar ? "، " : ", ");
      return ar ? `شهرياً في ${days}` : `Monthly on the ${days}`;
    }
    case "yearly": {
      const { day, month } = parts(rule.startDate);
      const monthName = new Intl.DateTimeFormat(ar ? "ar-JO" : "en-US", { month: "long" }).format(
        new Date(2024, month - 1, 1),
      );
      if (interval === 1) return ar ? `سنوياً في ${day} ${monthName}` : `Yearly on ${ordinal(day)} ${monthName}`;
      return ar
        ? `كل ${interval} سنوات في ${day} ${monthName}`
        : `Every ${interval} years on ${ordinal(day)} ${monthName}`;
    }
    default: {
      const day = rule.byMonthDays?.[0] ?? parts(rule.startDate).day;
      const dayLabel = day >= 29 ? (ar ? `${day} (أو آخر يوم)` : `${ordinal(day)} (or last day)`) : ordinal(day);
      if (interval === 1) return ar ? `شهرياً في ${dayLabel}` : `Monthly on the ${dayLabel}`;
      return ar ? `كل ${interval} أشهر في ${dayLabel}` : `Every ${interval} months on the ${dayLabel}`;
    }
  }
}

function englishOrdinal(n: number): string {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}
