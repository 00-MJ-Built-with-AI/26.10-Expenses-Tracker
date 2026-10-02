/**
 * Sanity checks for the money, date, recurrence and installment logic.
 * Run with: npm run check:core
 *
 * These are the rules the rest of the app trusts blindly, so they get verified
 * against hand-worked examples rather than against themselves.
 */

import { formatMoney, parseAmount, splitEvenly, toMinor, convert } from "../src/lib/money";
import { cycleRange, addMonths, monthWithAnchorDay } from "../src/lib/dates";
import { generateOccurrences, describeRule } from "../src/lib/recurrence";
import { computeInstallment, buildSchedule, installmentPosition } from "../src/lib/installments";

let passed = 0;
let failed = 0;

function check(label: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    passed += 1;
    console.log(`  ok   ${label}`);
  } else {
    failed += 1;
    console.log(`  FAIL ${label}\n       expected ${e}\n       actual   ${a}`);
  }
}

console.log("\nMoney — JOD has 3 decimals, USD has 2");
check("12.750 JOD → fils", toMinor(12.75, "JOD"), 12750);
check("12.75 USD → cents", toMinor(12.75, "USD"), 1275);
check("parse '1,250.500' JOD", parseAmount("1,250.500", "JOD"), 1250500);
check("parse Arabic digits '٢٥٠٫٥'", parseAmount("٢٥٠٫٥", "JOD"), 250500);
check("parse '1.234,56' EUR", parseAmount("1.234,56", "EUR"), 123456);
check("parse junk", parseAmount("abc", "JOD"), null);
check("format 1250500 JOD", formatMoney(1250500, "JOD"), "1,250.500 JOD");
check("format negative USD", formatMoney(-1275, "USD"), "-12.75 USD");
check("convert 10 JOD → USD @1.41", convert(10000, "JOD", "USD", 1.41), 1410);
check("split 1000 into 3", splitEvenly(1000, 3), [333, 333, 334]);
check("split sums back", splitEvenly(1000, 3).reduce((a, b) => a + b, 0), 1000);
check("split 100000 into 7 sums back", splitEvenly(100000, 7).reduce((a, b) => a + b, 0), 100000);

console.log("\nDates — month ends and salary cycles");
check("31 Jan + 1 month clamps", addMonths("2026-01-31", 1), "2026-02-28");
check("anchor 31 in Feb (clamp)", monthWithAnchorDay(2026, 2, 31, "clamp"), "2026-02-28");
check("anchor 31 in Feb (skip)", monthWithAnchorDay(2026, 2, 31, "skip"), null);
check("leap year Feb", monthWithAnchorDay(2028, 2, 31, "clamp"), "2028-02-29");
check("calendar cycle", cycleRange("2026-08-05", 1), { start: "2026-08-01", end: "2026-08-31" });
check("salary cycle, after payday", cycleRange("2026-08-26", 25), { start: "2026-08-25", end: "2026-09-24" });
check("salary cycle, before payday", cycleRange("2026-08-05", 25), { start: "2026-07-25", end: "2026-08-24" });

console.log("\nRecurrence — the 31st must come back, not stay clamped");
check(
  "monthly on the 31st",
  generateOccurrences(
    { freq: "monthly", interval: 1, startDate: "2026-01-31", endOfMonthPolicy: "clamp" },
    { until: "2026-05-31" },
  ),
  ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"],
);
check(
  "twice a month (1st and 15th)",
  generateOccurrences(
    { freq: "monthly_days", interval: 1, byMonthDays: [1, 15], startDate: "2026-08-01" },
    { until: "2026-09-30" },
  ),
  ["2026-08-01", "2026-08-15", "2026-09-01", "2026-09-15"],
);
check(
  "every 2 weeks on Friday",
  generateOccurrences(
    { freq: "weekly", interval: 2, byWeekdays: [5], startDate: "2026-08-07" },
    { until: "2026-09-20" },
  ),
  ["2026-08-07", "2026-08-21", "2026-09-04", "2026-09-18"],
);
check(
  "quarterly",
  generateOccurrences(
    { freq: "monthly", interval: 3, startDate: "2026-01-15" },
    { until: "2026-12-31" },
  ),
  ["2026-01-15", "2026-04-15", "2026-07-15", "2026-10-15"],
);
check(
  "yearly",
  generateOccurrences({ freq: "yearly", interval: 1, startDate: "2026-03-10" }, { until: "2029-01-01" }),
  ["2026-03-10", "2027-03-10", "2028-03-10"],
);
check(
  "count limit of 3",
  generateOccurrences({ freq: "monthly", interval: 1, startDate: "2026-01-10", count: 3 }, { until: "2027-01-01" }),
  ["2026-01-10", "2026-02-10", "2026-03-10"],
);
check(
  "endDate is inclusive",
  generateOccurrences(
    { freq: "monthly", interval: 1, startDate: "2026-01-10", endDate: "2026-03-10" },
    { until: "2027-01-01" },
  ),
  ["2026-01-10", "2026-02-10", "2026-03-10"],
);
check(
  "'from' filters but count still measures from the start",
  generateOccurrences(
    { freq: "monthly", interval: 1, startDate: "2026-01-10", count: 4 },
    { from: "2026-03-01", until: "2027-01-01" },
  ),
  ["2026-03-10", "2026-04-10"],
);
check("describe monthly", describeRule({ freq: "monthly", interval: 1, startDate: "2026-08-05" }), "Monthly on the 5th");

console.log("\nInstallments — both directions, and the total must survive rounding");
const fromTotal = computeInstallment({ totalAmount: 1_000_000, months: 12 });
check("1000 JOD / 12 → monthly", fromTotal.monthlyAmount, 83_333);
check("1000 JOD / 12 → schedule sums back", fromTotal.monthlyBreakdown.reduce((a, b) => a + b, 0), 1_000_000);
check("last instalment absorbs remainder", fromTotal.monthlyBreakdown[11], 83_337);

const fromMonthly = computeInstallment({ monthlyAmount: 100_000, months: 12 });
check("100 JOD × 12 → total", fromMonthly.totalAmount, 1_200_000);

const withDown = computeInstallment({ totalAmount: 1_700_000, months: 12, downPayment: 500_000 });
check("down payment reduces financed", withDown.financedAmount, 1_200_000);
check("with down payment → monthly", withDown.monthlyAmount, 100_000);

const schedule = buildSchedule(withDown, "2026-08-05");
check("down payment is entry 1", { seq: schedule[0].seq, amount: schedule[0].amount, down: schedule[0].isDownPayment }, { seq: 1, amount: 500_000, down: true });
check("monthlies start a month later", schedule[1].dueDate, "2026-09-05");
check("13 entries: 1 down + 12 months", schedule.length, 13);
check("schedule total = payable", schedule.reduce((a, e) => a + e.amount, 0), withDown.totalPayable);

console.log("\nInstallment position — a down payment must not shift the month numbers");
check("no down payment: seq 1 is month 1", installmentPosition(1, 12, null), { index: 1, of: 12 });
check("no down payment: seq 12 is month 12", installmentPosition(12, 12, null), { index: 12, of: 12 });
check("with a down payment, seq 1 IS the down payment", installmentPosition(1, 15, 500_000), { isDownPayment: true });
check("with a down payment, seq 2 is month 1", installmentPosition(2, 15, 500_000), { index: 1, of: 15 });
check("with a down payment, seq 16 is month 15", installmentPosition(16, 15, 500_000), { index: 15, of: 15 });
check("never reports past the end", installmentPosition(17, 15, 500_000), null);
check("no count means no label", installmentPosition(3, null, null), null);

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
