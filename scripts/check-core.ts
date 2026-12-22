/**
 * Sanity checks for the money, date, recurrence and installment logic.
 * Run with: npm run check:core
 *
 * These are the rules the rest of the app trusts blindly, so they get verified
 * against hand-worked examples rather than against themselves.
 */

import { formatMoney, parseAmount, splitEvenly, toMinor, convert } from "../src/lib/money";
import { addDays, cycleRange, addMonths, monthWithAnchorDay } from "../src/lib/dates";
import { generateOccurrences, describeRule, occurrencesPerYear } from "../src/lib/recurrence";
import {
  buildJourney, everydayMovements, monthlyDates, neededPerPayment, purchaseMovements, walk, type Movement,
} from "../src/lib/journey-walk";
import { formatPurchase, parsePurchase } from "../src/lib/overview-prefs";
import { groupEntries, type LooseEntry } from "../src/lib/categorise-group";
import { parseNavOrder } from "../src/lib/nav";
import { cardBalance, cardFigures, paysFrom } from "../src/lib/card";
import { backupFileName, DAILY_LABEL, dayOfBackup, filesToDrop } from "../src/lib/backup-name";
import { computeInstallment, buildSchedule, installmentPosition, planEnd, planSpans } from "../src/lib/installments";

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
check("format 1250500 JOD", formatMoney(1250500, "JOD"), "1,250.5 JOD");
check("whole amounts carry no zeros", formatMoney(500000, "JOD"), "500 JOD");
check("1,500 is fifteen hundred", parseAmount("1,500", "JOD"), 1500000);
check("1,234,567 too", parseAmount("1,234,567", "JOD"), 1234567000);
check("1,5 is still one and a half", parseAmount("1,5", "JOD"), 1500);
check("two decimals survive", formatMoney(500250, "JOD"), "500.25 JOD");
check("all three decimals survive", formatMoney(26105, "JOD"), "26.105 JOD");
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

console.log("\nCadence — the presets a plan offers must mean what they say");
check("monthly is 12 a year", occurrencesPerYear({ freq: "monthly", interval: 1 }), 12);
check("every 2 months is 6 a year", occurrencesPerYear({ freq: "monthly", interval: 2 }), 6);
check("every 3 months is 4 a year", occurrencesPerYear({ freq: "monthly", interval: 3 }), 4);
check("every 4 months is 3 a year", occurrencesPerYear({ freq: "monthly", interval: 4 }), 3);
check("every 6 months is twice a year", occurrencesPerYear({ freq: "monthly", interval: 6 }), 2);
check("yearly is once a year", occurrencesPerYear({ freq: "yearly", interval: 1 }), 1);
check("every 2 years is half a year", occurrencesPerYear({ freq: "yearly", interval: 2 }), 0.5);
check("weekly is 52 a year", occurrencesPerYear({ freq: "weekly", interval: 1 }), 52);
check("fortnightly is 26 a year", occurrencesPerYear({ freq: "weekly", interval: 2 }), 26);
check(
  "twice a month is 24 a year",
  occurrencesPerYear({ freq: "monthly_days", interval: 1, byMonthDays: [1, 15] }),
  24,
);
check("a bad interval falls back to monthly", occurrencesPerYear({ freq: "monthly", interval: 0 }), 12);

// The cadences the plan form offers, checked against what the engine produces
// over a real year — a preset that claims "4 times a year" must generate four.
const quarterly = generateOccurrences(
  { freq: "monthly", interval: 3, startDate: "2026-01-15" },
  { until: "2026-12-31" },
);
check("every 3 months really lands 4 times in a year", quarterly.length, 4);
check("and on the same day each time", quarterly.join(","), "2026-01-15,2026-04-15,2026-07-15,2026-10-15");

const thrice = generateOccurrences(
  { freq: "monthly", interval: 4, startDate: "2026-02-01" },
  { until: "2027-01-31" },
);
check("every 4 months really lands 3 times in a year", thrice.length, 3);

console.log("\nJourney — checked against sums done by hand");
const move = (key: string, due: string, amount: number, kind: "bill" | "debt" = "bill"): Movement => ({
  key, due, amount, kind, title: key, titleAr: null, account: null, area: null, href: "/",
});
const trip = walk({
  balance: 1000,
  from: "2026-12-22",
  until: "2027-03-31",
  monthSoFar: { in: 300, out: 500 },
  movements: [
    move("late", "2026-12-10", -100),
    move("rent", "2027-01-01", -600),
    move("salary", "2027-01-01", 200),
    move("loan", "2027-02-10", -900, "debt"),
    move("beyond", "2027-04-01", -5000),
  ],
});
check("this month opened with what was there before its entries", trip.months[0].opening, 1200);
check("a late bill counts today", { date: trip.months[0].events[0].date, since: trip.months[0].events[0].lateSince }, { date: "2026-12-22", since: "2026-12-10" });
check("January opens with what December left", trip.months[1].opening, 900);
check("same day: money in is applied before money out", trip.months[1].events.map((e) => e.key), ["salary", "rent"]);
check("February opens at 500", trip.months[2].opening, 500);
check("March opens in the red after the loan", trip.months[3].opening, -400);
check("but not if the loan weren't paid", trip.months[3].openingWithoutDebts, 500);
check("money runs out the day the loan is due", trip.runsOutOn, "2027-02-10");
check("lowest point", trip.lowest, { balance: -400, date: "2027-02-10" });
check("every month opens where the last one closed", trip.months.slice(1).every((m, i) => m.opening === trip.months[i].closing), true);
check("opening + in - out = closing, every month", trip.months.every((m) => m.opening + m.in - m.out === m.closing), true);
check("nothing past the end is counted", trip.points.at(-1), { date: "2027-03-31", balance: -400, withoutDebts: 500 });
check("four months, December to March", trip.months.map((m) => m.start), ["2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01"]);
const cycle = walk({ balance: 0, from: "2026-12-22", until: "2027-01-24", movements: [], monthStartDay: 25 });
check("a salary-day month is respected", cycle.months.map((m) => m.start), ["2026-11-25", "2026-12-25"]);

console.log("\nTrying out a monthly income");
check("the 31st lands on the last day of shorter months", monthlyDates(31, "2026-12-22", "2027-04-30"), ["2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
check("a day already gone this month starts next month", monthlyDates(5, "2026-12-22", "2027-02-10"), ["2027-01-05", "2027-02-05"]);
const debtsAhead = [{ date: "2027-01-01", balance: 100 }, { date: "2027-02-10", balance: -300 }, { date: "2027-03-20", balance: -900 }];
check("three payments must cover the 900 dip", neededPerPayment(debtsAhead, ["2027-01-05", "2027-02-05", "2027-03-05"]), { amount: 300, shortOn: null });
check("starting later costs more each time", neededPerPayment(debtsAhead, ["2027-02-05", "2027-03-05"]), { amount: 450, shortOn: null });
check("too late: it dips before the first payment", neededPerPayment(debtsAhead, ["2027-03-05"]), { amount: 900, shortOn: "2027-02-10" });
check("enough already needs nothing", neededPerPayment([{ date: "2027-01-01", balance: 5 }], ["2027-01-05"]), { amount: 0, shortOn: null });
const bills = ["2027-01-10", "2027-02-10", "2027-03-10"].map((due) => move(due, due, -500));
const pay = monthlyDates(1, "2026-12-22", "2027-03-31");
const least = neededPerPayment(walk({ balance: 200, from: "2026-12-22", until: "2027-03-31", movements: bills }).points, pay).amount;
const withIncome = (amount: number) => walk({ balance: 200, from: "2026-12-22", until: "2027-03-31", movements: [...bills, ...pay.map((due) => move(`t${due}`, due, amount))] }).runsOutOn;
check("the amount it asks for is enough, and one less isn't", [withIncome(least), withIncome(least - 1)], [null, "2027-03-10"]);

console.log("\nEveryday spending in the forecast");
const drip = everydayMovements(300_000, "2026-12-22", "2027-02-28", 1);
const inMonth = (key: string) => drip.filter((m) => m.due.startsWith(key)).reduce((sum, m) => sum + m.amount, 0);
check("a whole month takes exactly the amount", [inMonth("2027-01"), inMonth("2027-02")], [-300_000, -300_000]);
check("this month only the 9 days left of 31", inMonth("2026-12"), -Math.round((300_000 * 9) / 31));
check("nothing before today, nothing past the end", [drip[0].due > "2026-12-22", drip.at(-1)!.due], [true, "2027-02-28"]);
check("about once a week", drip.filter((m) => m.due.startsWith("2027-01")).map((m) => m.due), ["2027-01-07", "2027-01-14", "2027-01-21", "2027-01-31"]);
check("on the last day of a month nothing is left of it", everydayMovements(300_000, "2026-12-31", "2027-01-31", 1)[0].due, "2027-01-07");
const salary = everydayMovements(100_001, "2026-12-26", "2027-02-24", 25);
check("a salary-day month adds up too", salary.filter((m) => m.due > "2027-01-24").reduce((sum, m) => sum + m.amount, 0), -100_001);
const whole = everydayMovements(400_000, "2026-12-23", "2027-01-31", 1, 1000);
check("in whole units, and still exact over a month", [whole.every((m) => m.amount % 1000 === 0), whole.filter((m) => m.due > "2027").reduce((sum, m) => sum + m.amount, 0)], [true, -400_000]);
check("zero counts nothing", everydayMovements(0, "2026-12-22", "2027-02-28", 1), []);
const plainBase = { today: "2026-12-22", balance: 1000, past: [], undated: { owe: 0, owed: 0, count: 0 }, movements: [], monthSoFar: { in: 0, out: 0 }, monthStartDay: 1, unit: 1 };
check("money that lasts forever runs out once you eat", [buildJourney({ ...plainBase, everyday: 0 }, 12).runsOutOn, buildJourney({ ...plainBase, everyday: 500 }, 12).runsOutOn], [null, "2027-02-21"]);

console.log("\nCan I afford this");
const split = purchaseMovements({ price: 1000, parts: 3, first: "2027-01-31" }, "2026-12-22", "TV");
check("three months, on the last day of a short one", split.map((m) => m.due), ["2027-01-31", "2027-02-28", "2027-03-31"]);
check("adds up to the price", split.map((m) => m.amount), [-333, -333, -334]);
check("all at once is one payment", purchaseMovements({ price: 1000, parts: 1, first: "2027-01-31" }, "2026-12-22", "TV").map((m) => [m.due, m.amount]), [["2027-01-31", -1000]]);
check("a day that has gone means today", purchaseMovements({ price: 5, parts: 1, first: "2026-01-01" }, "2026-12-22", "TV")[0].due, "2026-12-22");
check("48 months is 48 payments", purchaseMovements({ price: 4800, parts: 48, first: "2026-12-31" }, "2026-12-22", "TV").length, 48);
check("the test survives its cookie", parsePurchase(formatPurchase({ price: 1000, parts: 12, first: "2027-01-31" })), { price: 1000, parts: 12, first: "2027-01-31" });
check("and a broken one is ignored", parsePurchase("x_5_never"), { price: 0, parts: 1, first: null });

console.log("\nEntries without a category");
const loose = (id: string, over: Partial<LooseEntry> = {}): LooseEntry => ({
  id, type: "expense", date: "2026-12-10", baseAmount: 100, payee: null, note: null, planId: null, plan: null,
  account: { name: "Cash", nameAr: null }, area: null, ...over,
});
const phone = { planId: "p", plan: { title: "Phone", titleAr: null, categoryId: "mobile" } };
const gathered = groupEntries(
  [
    loose("1", { ...phone, date: "2026-12-28" }), loose("2", { ...phone, date: "2026-11-28" }),
    loose("3", { payee: "Shop" }), loose("4", { payee: " shop " }), loose("5", { payee: "Shop", type: "income" }),
    loose("6", { baseAmount: 900 }), loose("7"),
  ],
  new Map([["expense:shop", "food"], ["income:shop", "gone"]]),
  new Set(["mobile", "food"]),
);
check("one plan is one row, one name is one row, the nameless stay apart", gathered.map((g) => g.ids.join("")).sort(), ["12", "34", "5", "6", "7"]);
check("biggest first", gathered[0].ids, ["6"]);
const phones = gathered.find((g) => g.key === "p")!;
check("a plan suggests its own category, and shows its dates", [phones.suggestion, phones.from, phones.to, phones.total], ["mobile", "2026-11-28", "2026-12-28", 200]);
check("a name suggests what it was last time", gathered.find((g) => g.ids[0] === "3")!.suggestion, "food");
check("never a category that's gone", gathered.find((g) => g.ids[0] === "5")!.suggestion, null);

console.log("\nDaily backup files");
const daily = (day: string, time = "10-00") => `Expenses Backup (daily) - ${day} Tuesday ${time}.json`;
check("a name the app gives is one it knows", dayOfBackup(backupFileName(new Date(2026, 11, 22, 15, 4), DAILY_LABEL)), "2026-12-22");
check("only the day's last one stays", filesToDrop([daily("2026-12-22", "09-00"), daily("2026-12-22", "15-00"), daily("2026-12-21")]), [daily("2026-12-22", "09-00")]);
const many = Array.from({ length: 33 }, (_, i) => daily(addDays("2026-11-01", i)));
check("30 days are kept, the oldest go", filesToDrop(many).sort(), many.slice(0, 3));
check("nothing else is ever touched", filesToDrop([...many.slice(3), "Expenses Backup - 2020-01-01 Monday 10-00.json", "taxes.xlsx", "Expenses Backup (daily) - notes.json", `${daily("2020-01-01")}.part`]), []);

console.log("\nCredit cards — owed is what's left on the plans inside");
const visa = (left: number, opening = 0) => cardFigures({ type: "card", creditLimit: 1500_000, balance: cardBalance(opening, left) });
check("750 still to pay on a 1,500 card leaves 750", visa(750_000), { owed: 750_000, left: 750_000, used: 0.5 });
check("paying a 50 month frees 50", visa(700_000)?.left, 800_000);
check("undoing it takes the 50 back", visa(750_000)?.left, 750_000);
check("an empty card has its whole limit", visa(0), { owed: 0, left: 1500_000, used: 0 });
check("debt from before tracking is added", visa(750_000, -100_000)?.owed, 850_000);
check("a limit typed as opening balance changes nothing", visa(750_000, 1500_000)?.owed, 750_000);
const wallets = [
  { id: "cash", type: "cash" }, { id: "bank", type: "bank" }, { id: "gone", type: "bank", archived: true },
  { id: "a", type: "card", payFromAccountId: "cash" }, { id: "b", type: "card" }, { id: "c", type: "card", payFromAccountId: "gone" },
];
check("a card pays from its chosen account", paysFrom("a", wallets), "cash");
check("or the first bank account", paysFrom("b", wallets), "bank");
check("never an archived one", paysFrom("c", wallets), "bank");
check("anything else pays for itself", paysFrom("cash", wallets), "cash");

console.log("\nWhen a plan ends, and how many are left");
// Rebuilt twice: seq has climbed past the count, dates haven't.
const rebuilt = [
  { id: "a", seq: 2, status: "paid", dueDate: "2026-11-28" }, { id: "b", seq: 7, status: "paid", dueDate: "2026-12-28" },
  { id: "d", seq: 9, status: "due", dueDate: "2027-02-28" }, { id: "c", seq: 8, status: "due", dueDate: "2027-01-28" },
];
const four = { kind: "installment", endDate: null, count: 4 };
check("an installment ends on its last unpaid date", planEnd(four, rebuilt), { forever: false, last: "2027-02-28", left: 2 });
check("a bill with no end goes on forever", planEnd({ kind: "recurring", endDate: null, count: null }, rebuilt), { forever: true, last: null, left: 0 });
check("one with a number of times doesn't", planEnd({ kind: "recurring", endDate: null, count: 4 }, rebuilt).left, 2);
check("nor one with an end date", planEnd({ kind: "recurring", endDate: "2027-03-01", count: null }, rebuilt).last, "2027-02-28");
check("all paid leaves nothing", planEnd(four, rebuilt.slice(0, 2)), { forever: false, last: null, left: 0 });
const spans = planSpans(four, rebuilt);
check("places follow the date, not the row number", ["a", "b", "c", "d"].map((id) => spans.get(id)!.place), [1, 2, 3, 4]);
check("unpaid ones after each", ["a", "b", "c", "d"].map((id) => spans.get(id)!.after), [2, 2, 1, 0]);

console.log("\nMenu order and backup name");
check("a new screen lands beside its neighbour", parseNavOrder("home.history.transactions.plans.debts.accounts.reports.settings").slice(0, 3), ["home", "overview", "history"]);
check("backup name", backupFileName(new Date(2026, 11, 22, 15, 4)), "Expenses Backup - 2026-12-22 Tuesday 15-04.json");

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
