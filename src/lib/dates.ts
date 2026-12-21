/**
 * Plain-date handling.
 *
 * Due dates and transaction dates are calendar facts, not moments in time: rent
 * due on the 5th is due on the 5th whether you open the app in Amman or in
 * London. Storing them as timestamps is how apps end up showing bills a day
 * early for half their users. So they are "YYYY-MM-DD" strings throughout —
 * which also happen to sort correctly as plain text.
 */

export type PlainDate = string; // "YYYY-MM-DD"

const PLAIN_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isPlainDate(value: unknown): value is PlainDate {
  return typeof value === "string" && PLAIN_DATE_RE.test(value);
}

export function plainDate(year: number, month: number, day: number): PlainDate {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function parts(date: PlainDate): { year: number; month: number; day: number } {
  return {
    year: Number(date.slice(0, 4)),
    month: Number(date.slice(5, 7)),
    day: Number(date.slice(8, 10)),
  };
}

/** Today in the user's own timezone. */
export function today(): PlainDate {
  return fromDate(new Date());
}

/** A JS Date → plain date, read in local time (not UTC). */
export function fromDate(d: Date): PlainDate {
  return plainDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/**
 * Plain date → JS Date at local midday. Midday rather than midnight so that a
 * daylight-saving shift can never roll the date backwards into the previous day.
 */
export function toDate(date: PlainDate): Date {
  const { year, month, day } = parts(date);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function addDays(date: PlainDate, days: number): PlainDate {
  const d = toDate(date);
  d.setDate(d.getDate() + days);
  return fromDate(d);
}

export function addWeeks(date: PlainDate, weeks: number): PlainDate {
  return addDays(date, weeks * 7);
}

/**
 * Add months, clamping the day to the end of the target month.
 * 2026-01-31 + 1 month → 2026-02-28.
 *
 * Note this clamps the CURRENT day. For a repeating series always use
 * {@link monthWithAnchorDay} instead, so that a plan anchored on the 31st
 * returns to the 31st in March instead of being stuck on the 28th forever.
 */
export function addMonths(date: PlainDate, months: number): PlainDate {
  const { year, month, day } = parts(date);
  const total = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(total / 12);
  const targetMonth = (total % 12) + 1;
  return plainDate(targetYear, targetMonth, Math.min(day, daysInMonth(targetYear, targetMonth)));
}

export function addYears(date: PlainDate, years: number): PlainDate {
  return addMonths(date, years * 12);
}

/**
 * The date in (year, month) on the series' anchor day.
 *
 * Returns null when the day doesn't exist in that month and the policy is
 * "skip" — e.g. an anchor of 31 in February means that month simply has no
 * occurrence. With "clamp" (the default) it falls back to the last day.
 */
export function monthWithAnchorDay(
  year: number,
  month: number,
  anchorDay: number,
  policy: "clamp" | "skip" = "clamp",
): PlainDate | null {
  const last = daysInMonth(year, month);
  if (anchorDay > last) {
    if (policy === "skip") return null;
    return plainDate(year, month, last);
  }
  return plainDate(year, month, anchorDay);
}

export function compare(a: PlainDate, b: PlainDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export const isBefore = (a: PlainDate, b: PlainDate) => a < b;
export const isAfter = (a: PlainDate, b: PlainDate) => a > b;
export const isSameOrBefore = (a: PlainDate, b: PlainDate) => a <= b;
export const isSameOrAfter = (a: PlainDate, b: PlainDate) => a >= b;

export function min(a: PlainDate, b: PlainDate): PlainDate {
  return a <= b ? a : b;
}

export function max(a: PlainDate, b: PlainDate): PlainDate {
  return a >= b ? a : b;
}

export function daysBetween(from: PlainDate, to: PlainDate): number {
  const ms = toDate(to).getTime() - toDate(from).getTime();
  return Math.round(ms / 86_400_000);
}

/** "2026-08-05" → "2026-08" */
export function monthKey(date: PlainDate): string {
  return date.slice(0, 7);
}

export function startOfMonth(date: PlainDate): PlainDate {
  const { year, month } = parts(date);
  return plainDate(year, month, 1);
}

export function endOfMonth(date: PlainDate): PlainDate {
  const { year, month } = parts(date);
  return plainDate(year, month, daysInMonth(year, month));
}

/**
 * The financial period containing `date`.
 *
 * With monthStartDay = 1 this is just the calendar month. With 25 it runs from
 * the 25th to the 24th — the salary cycle — so "this month" in the app matches
 * the month the user actually lives in.
 */
export function cycleRange(
  date: PlainDate,
  monthStartDay = 1,
): { start: PlainDate; end: PlainDate } {
  if (monthStartDay <= 1) {
    return { start: startOfMonth(date), end: endOfMonth(date) };
  }

  const { year, month, day } = parts(date);
  const anchor = (y: number, m: number) => {
    const last = daysInMonth(y, m);
    return plainDate(y, m, Math.min(monthStartDay, last));
  };

  const start = day >= Math.min(monthStartDay, daysInMonth(year, month))
    ? anchor(year, month)
    : anchor(...prevMonth(year, month));

  const nextStart = addOneCycle(start, monthStartDay);
  return { start, end: addDays(nextStart, -1) };
}

function prevMonth(year: number, month: number): [number, number] {
  return month === 1 ? [year - 1, 12] : [year, month - 1];
}

function addOneCycle(start: PlainDate, monthStartDay: number): PlainDate {
  const { year, month } = parts(start);
  const [ny, nm] = month === 12 ? [year + 1, 1] : [year, month + 1];
  return plainDate(ny, nm, Math.min(monthStartDay, daysInMonth(ny, nm)));
}

/**
 * End of the current year plus one quarter — 31 March of next year.
 *
 * The display ceiling for plans that never end. Something with no end date has
 * occurrences materialised two years out; listing all of them would bury real
 * activity, but stopping at a rolling few months hides next year's commitments
 * entirely. The turn of the year plus a quarter is the compromise.
 */
export function endOfYearPlusQuarter(from: PlainDate = today()): PlainDate {
  return plainDate(parts(from).year + 1, 3, 31);
}

/** Label for the cycle a date falls in, e.g. "August 2026" / "أغسطس 2026". */
export function formatMonth(date: PlainDate, locale = "en"): string {
  const intlLocale = locale === "ar" ? "ar-JO-u-nu-latn" : "en-US";
  return new Intl.DateTimeFormat(intlLocale, { month: "long", year: "numeric" }).format(toDate(date));
}

/**
 * `short` drops the year only when it is this year. "Dec 31" twice in one list,
 * meaning two different years, is worse than a slightly longer label.
 */
export function formatDate(date: PlainDate, locale = "en", style: "short" | "medium" | "long" = "medium"): string {
  const intlLocale = locale === "ar" ? "ar-JO-u-nu-latn" : "en-US";
  const options: Intl.DateTimeFormatOptions =
    style === "short"
      ? {
          day: "numeric",
          month: "short",
          ...(parts(date).year === parts(today()).year ? {} : { year: "numeric" }),
        }
      : style === "long"
        ? { weekday: "long", day: "numeric", month: "long", year: "numeric" }
        : { day: "numeric", month: "short", year: "numeric" };
  return new Intl.DateTimeFormat(intlLocale, options).format(toDate(date));
}

export function formatWeekday(date: PlainDate, locale = "en"): string {
  const intlLocale = locale === "ar" ? "ar-JO-u-nu-latn" : "en-US";
  return new Intl.DateTimeFormat(intlLocale, { weekday: "long" }).format(toDate(date));
}

/** 0 = Sunday … 6 = Saturday, matching the byWeekdays JSON stored on plans. */
export function weekday(date: PlainDate): number {
  return toDate(date).getDay();
}

/**
 * "Today", "Tomorrow", "3 days ago" — used on the due list where the gap
 * matters more than the exact date.
 */
export function relativeDays(date: PlainDate, from: PlainDate = today()): number {
  return daysBetween(from, date);
}
