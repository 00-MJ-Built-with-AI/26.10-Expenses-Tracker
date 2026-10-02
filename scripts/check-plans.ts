/**
 * End-to-end checks for plan materialisation and the four edit scopes, run
 * against the real database. Everything it creates is deleted again at the end.
 *
 * Run with: npm run check:plans
 */

import "dotenv/config";
import { db } from "../src/lib/db";
import {
  materializeInstallment,
  materializePlan,
  applyPlanEdit,
  applyPlanDelete,
  rescheduleUnpaid,
} from "../src/lib/plans/service";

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

async function main() {
  const workspace = await db.workspace.findFirstOrThrow();
  const account = await db.account.findFirstOrThrow({ where: { workspaceId: workspace.id } });
  const createdPlanIds: string[] = [];

  const makeRecurring = async (title: string, amount: number, extra: Record<string, unknown> = {}) => {
    const plan = await db.plan.create({
      data: {
        workspaceId: workspace.id,
        kind: "recurring",
        txType: "expense",
        title,
        accountId: account.id,
        currency: account.currency,
        amount,
        amountMode: "fixed",
        freq: "monthly",
        interval: 1,
        endOfMonthPolicy: "clamp",
        startDate: "2026-01-15",
        count: 12,
        status: "active",
        seriesId: crypto.randomUUID(),
        ...extra,
      },
    });
    createdPlanIds.push(plan.id);
    await materializePlan(plan.id, 36);
    return plan;
  };

  const occurrencesOf = (planId: string) =>
    db.occurrence.findMany({ where: { planId }, orderBy: { seq: "asc" } });

  console.log("\nMaterialisation");
  const plan = await makeRecurring("Rent test", 50_000);
  let rows = await occurrencesOf(plan.id);
  check("12 occurrences created", rows.length, 12);
  check("first is the start date", rows[0].dueDate, "2026-01-15");
  check("twelfth is a year later", rows[11].dueDate, "2026-12-15");
  check("all carry the plan amount", new Set(rows.map((r) => r.plannedAmount)).size, 1);

  const again = await materializePlan(plan.id, 36);
  check("re-running creates nothing new", again, 0);

  console.log("\nScope: only this one");
  await applyPlanEdit({ occurrenceId: rows[5].id, scope: "this", fields: { amount: 99_000 } });
  rows = await occurrencesOf(plan.id);
  check("the edited one changed", rows[5].plannedAmount, 99_000);
  check("it is flagged an exception", rows[5].isException, true);
  check("its neighbours did not change", [rows[4].plannedAmount, rows[6].plannedAmount], [50_000, 50_000]);
  check("the plan default is untouched", (await db.plan.findUniqueOrThrow({ where: { id: plan.id } })).amount, 50_000);

  console.log("\nScope: all past");
  await applyPlanEdit({ occurrenceId: rows[7].id, scope: "all_past", fields: { amount: 60_000 } });
  rows = await occurrencesOf(plan.id);
  check("occurrence 1 rewritten", rows[0].plannedAmount, 60_000);
  check("occurrence 8 (the pivot) rewritten", rows[7].plannedAmount, 60_000);
  check("the exception was left alone", rows[5].plannedAmount, 99_000);
  check("the future is untouched", rows[8].plannedAmount, 50_000);
  check(
    "the plan default is untouched",
    (await db.plan.findUniqueOrThrow({ where: { id: plan.id } })).amount,
    50_000,
  );

  console.log("\nScope: all occurrences");
  await applyPlanEdit({ occurrenceId: rows[3].id, scope: "all", fields: { amount: 70_000 } });
  rows = await occurrencesOf(plan.id);
  check("past rewritten", rows[0].plannedAmount, 70_000);
  check("future rewritten", rows[11].plannedAmount, 70_000);
  check("the exception still survives", rows[5].plannedAmount, 99_000);
  check(
    "the plan default now matches",
    (await db.plan.findUniqueOrThrow({ where: { id: plan.id } })).amount,
    70_000,
  );

  console.log("\nScope: this and all future (series split)");
  const splitPlan = await makeRecurring("Internet test", 25_000);
  const splitRows = await occurrencesOf(splitPlan.id);
  const pivot = splitRows[3]; // the 4th, 2026-04-15

  const { planId: newPlanId } = await applyPlanEdit({
    occurrenceId: pivot.id,
    scope: "this_and_future",
    fields: { amount: 30_000, title: "Internet (new price)" },
  });
  createdPlanIds.push(newPlanId);

  check("a new plan was created", newPlanId !== splitPlan.id, true);

  const oldPlan = await db.plan.findUniqueOrThrow({ where: { id: splitPlan.id } });
  const newPlan = await db.plan.findUniqueOrThrow({ where: { id: newPlanId } });
  const oldRows = await occurrencesOf(splitPlan.id);
  const newRows = await occurrencesOf(newPlanId);

  check("old series keeps the first 3", oldRows.length, 3);
  check("old series ends the day before the pivot", oldPlan.endDate, "2026-04-14");
  check("old series keeps the old price", oldRows[2].plannedAmount, 25_000);
  check("new series takes the remaining 9", newRows.length, 9);
  check("new series starts at the pivot", newPlan.startDate, "2026-04-15");
  check("new series uses the new price", newRows[0].plannedAmount, 30_000);
  check("new series carries the new title", newPlan.title, "Internet (new price)");
  check("both share a seriesId", newPlan.seriesId, oldPlan.seriesId);
  check("counts still add to 12", oldPlan.count! + newPlan.count!, 12);

  console.log("\nInstallments");
  const installment = await db.plan.create({
    data: {
      workspaceId: workspace.id,
      kind: "installment",
      txType: "expense",
      title: "Laptop test",
      accountId: account.id,
      currency: account.currency,
      amount: 100_000,
      freq: "monthly",
      interval: 1,
      startDate: "2026-03-10",
      count: 12,
      totalAmount: 1_700_000,
      downPayment: 500_000,
      status: "active",
      seriesId: crypto.randomUUID(),
    },
  });
  createdPlanIds.push(installment.id);
  await materializeInstallment(installment.id);

  const instRows = await occurrencesOf(installment.id);
  check("13 rows: down payment + 12 months", instRows.length, 13);
  check("down payment first, on the start date", [instRows[0].plannedAmount, instRows[0].dueDate], [500_000, "2026-03-10"]);
  check("monthlies begin a month later", instRows[1].dueDate, "2026-04-10");
  check("schedule sums to the payable total", instRows.reduce((sum, r) => sum + r.plannedAmount, 0), 1_700_000);

  console.log("\nDeleting at a scope");
  const deletePlanRecord = await makeRecurring("Delete test", 10_000);
  const deleteRows = await occurrencesOf(deletePlanRecord.id);
  await applyPlanDelete({ occurrenceId: deleteRows[5].id, scope: "this_and_future" });
  const leftovers = await occurrencesOf(deletePlanRecord.id);
  check("only the first 5 remain", leftovers.length, 5);

  console.log("\nMoving one entry's date");
  const movePlan = await makeRecurring("Move test", 40_000);
  let moveRows = await occurrencesOf(movePlan.id);

  // Pay the first one so the linked transaction can be checked too.
  const moveTx = await db.transaction.create({
    data: {
      workspaceId: workspace.id,
      type: "expense",
      amount: 40_000,
      currency: account.currency,
      baseAmount: 40_000,
      date: moveRows[0].dueDate,
      accountId: account.id,
      planId: movePlan.id,
    },
  });
  await db.occurrence.update({
    where: { id: moveRows[0].id },
    data: { status: "paid", transactionId: moveTx.id, paidAt: new Date() },
  });

  await applyPlanEdit({
    occurrenceId: moveRows[0].id,
    scope: "this",
    fields: { dueDate: "2026-01-20" },
  });
  moveRows = await occurrencesOf(movePlan.id);
  check("the entry moved", moveRows[0].dueDate, "2026-01-20");
  check("it is flagged an exception", moveRows[0].isException, true);
  check("its neighbour kept its date", moveRows[1].dueDate, "2026-02-15");
  check(
    "the paid transaction moved with it",
    (await db.transaction.findUniqueOrThrow({ where: { id: moveTx.id } })).date,
    "2026-01-20",
  );

  // A date must never spread across the series.
  await applyPlanEdit({
    occurrenceId: moveRows[3].id,
    scope: "all",
    fields: { amount: 45_000, dueDate: "2030-01-01" },
  });
  moveRows = await occurrencesOf(movePlan.id);
  check("a series-wide edit still applies the amount", moveRows[5].plannedAmount, 45_000);
  check("but never the date", moveRows[5].dueDate, "2026-06-15");

  console.log("\nRescheduling after a schedule change");
  const reschedulePlan = await makeRecurring("Reschedule test", 20_000);
  let reRows = await occurrencesOf(reschedulePlan.id);

  // Record two payments, then stretch the plan from 12 months to 18.
  for (const row of reRows.slice(0, 2)) {
    await db.occurrence.update({ where: { id: row.id }, data: { status: "paid" } });
  }
  await db.plan.update({ where: { id: reschedulePlan.id }, data: { count: 18 } });
  await rescheduleUnpaid(reschedulePlan.id);

  reRows = await occurrencesOf(reschedulePlan.id);
  const paidRows = reRows.filter((r) => r.status === "paid");
  check("both payments survived", paidRows.length, 2);
  check("paid dates untouched", [paidRows[0].dueDate, paidRows[1].dueDate], ["2026-01-15", "2026-02-15"]);
  check("18 entries in total", reRows.length, 18);
  check("no duplicate seq", new Set(reRows.map((r) => r.seq)).size, reRows.length);
  check("no duplicate dates", new Set(reRows.map((r) => r.dueDate)).size, reRows.length);
  check("runs to the 18th month", reRows[reRows.length - 1].dueDate, "2027-06-15");

  console.log("\nRescheduling with nothing paid yet");
  const cleanPlan = await makeRecurring("Clean reschedule", 30_000);
  await db.plan.update({ where: { id: cleanPlan.id }, data: { count: 6 } });
  await rescheduleUnpaid(cleanPlan.id);
  const cleanRows = await occurrencesOf(cleanPlan.id);
  check("shrunk to 6 entries", cleanRows.length, 6);
  check("numbering restarts at 1", cleanRows[0].seq, 1);

  console.log("\nMaterialising a finite plan past the rolling horizon");
  const longPlan = await db.plan.create({
    data: {
      workspaceId: workspace.id,
      kind: "recurring",
      txType: "expense",
      title: "Long finite test",
      accountId: account.id,
      currency: account.currency,
      amount: 10_000,
      freq: "monthly",
      interval: 1,
      endOfMonthPolicy: "clamp",
      startDate: "2026-01-15",
      // 40 months — well past the 24-month rolling horizon.
      count: 40,
      status: "active",
      seriesId: crypto.randomUUID(),
    },
  });
  createdPlanIds.push(longPlan.id);
  await materializePlan(longPlan.id, 24);
  check("all 40 generated, not just 24 months", (await occurrencesOf(longPlan.id)).length, 40);

  // Clean up everything this script created.
  await db.transaction.deleteMany({ where: { planId: { in: createdPlanIds } } });
  await db.occurrence.deleteMany({ where: { planId: { in: createdPlanIds } } });
  await db.plan.deleteMany({ where: { id: { in: createdPlanIds } } });

  const remaining = await db.plan.count({ where: { id: { in: createdPlanIds } } });
  check("test data cleaned up", remaining, 0);

  console.log(`\n${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (error) => {
  console.error(error);
  await db.$disconnect();
  process.exit(1);
});
