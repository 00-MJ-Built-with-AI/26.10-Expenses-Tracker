/**
 * Proves that undo puts things back exactly, on a throwaway database.
 *
 *   npm run check:history
 *
 * Each case makes a change through the same code the app uses, undoes it, and
 * compares EVERY row in the workspace with how it was — not just the row that
 * was edited, because the failures worth catching are the side effects.
 */

import "dotenv/config";
import { db } from "../src/lib/db";
import { TRACKED, undoPlan, undoTo, withHistory, getHistory, type TrackedEntity, type Verb } from "../src/lib/history";
import { applyPlanDelete, applyPlanEdit, materializeInstallment, materializePlan, rescheduleUnpaid } from "../src/lib/plans/service";

let passed = 0;
let failed = 0;
function check(label: string, ok: boolean, detail = "") {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`  ${ok ? "ok  " : "FAIL"} ${label}${ok ? "" : ` ${detail}`}`);
}

let ws = "";

async function state(): Promise<string> {
  const out: Record<string, unknown[]> = {};
  for (const entity of TRACKED) {
    const key = entity[0].toLowerCase() + entity.slice(1);
    const rows = await (db as unknown as Record<string, { findMany(a: unknown): Promise<Record<string, unknown>[]> }>)[key]
      .findMany({ where: { workspaceId: ws }, orderBy: { id: "asc" } });
    out[entity] = rows.map(({ updatedAt, ...row }) => (void updatedAt, row));
  }
  return JSON.stringify(out);
}

const act = (verb: Verb, entity: TrackedEntity, fn: () => Promise<unknown>) =>
  withHistory({ workspaceId: ws, userId: null, verb, entity }, async () => {
    await fn();
    return { ok: true as const };
  });
const newest = async () =>
  (await db.changeSet.findFirstOrThrow({ where: { workspaceId: ws }, orderBy: { createdAt: "desc" } })).id;

/** Do something, undo it, and demand the workspace is byte-for-byte as before. */
async function reversible(label: string, verb: Verb, entity: TrackedEntity, fn: () => Promise<unknown>) {
  const before = await state();
  await act(verb, entity, fn);
  const changed = await state();
  check(`${label} — changed something`, changed !== before);
  const id = await newest();
  const result = await undoTo(ws, null, id);
  check(`${label} — undone exactly`, result.ok && (await state()) === before, JSON.stringify(result));
  const redo = await undoTo(ws, null, await newest());
  check(`${label} — and redone exactly`, redo.ok && (await state()) === changed, JSON.stringify(redo));
  await undoTo(ws, null, await newest());
  check(`${label} — back again`, (await state()) === before);
}

async function main() {
  const workspace = await db.workspace.create({ data: { name: "History check" } });
  ws = workspace.id;
  const area = await db.area.create({ data: { workspaceId: ws, name: "MJ" } });
  const cash = await db.account.create({ data: { workspaceId: ws, name: "Cash" } });
  const card = await db.account.create({ data: { workspaceId: ws, name: "Visa", type: "card" } });
  const person = await db.person.create({ data: { workspaceId: ws, name: "Test Person" } });
  const tx = await db.transaction.create({
    data: { workspaceId: ws, type: "expense", date: "2026-01-01", amount: 5000, currency: "JOD", baseAmount: 5000, accountId: cash.id },
  });
  await db.attachment.create({
    data: { workspaceId: ws, transactionId: tx.id, fileName: "r.png", mimeType: "image/png", size: 1, storageKey: "k" },
  });
  await db.debtEntry.create({
    data: { workspaceId: ws, personId: person.id, direction: "borrowed", amount: 9000, date: "2026-01-01", transactionId: tx.id },
  });
  const installment = await db.plan.create({
    data: {
      workspaceId: ws, kind: "installment", title: "Piano", accountId: cash.id, amount: 1000, count: 6,
      totalAmount: 6000, startDate: "2026-01-05", seriesId: "a",
    },
  });
  await materializeInstallment(installment.id);
  const rent = await db.plan.create({
    data: { workspaceId: ws, kind: "recurring", title: "Rent", accountId: cash.id, amount: 300, startDate: "2026-01-01", count: 12, seriesId: "b" },
  });
  await materializePlan(rent.id);
  const occ = await db.occurrence.findMany({ where: { planId: installment.id }, orderBy: { seq: "asc" } });
  const rentOcc = await db.occurrence.findMany({ where: { planId: rent.id }, orderBy: { seq: "asc" } });

  const pay = (id: string, planId: string) => async () => {
    const paid = await db.transaction.create({
      data: { workspaceId: ws, type: "expense", date: "2026-01-05", amount: 1000, currency: "JOD", baseAmount: 1000, accountId: cash.id, planId },
    });
    await db.occurrence.update({ where: { id }, data: { status: "paid", transactionId: paid.id, paidAt: new Date() } });
  };

  console.log("\nEach kind of change, undone and redone");
  await reversible("editing an amount", "update", "Transaction", () =>
    db.transaction.update({ where: { id: tx.id }, data: { amount: 7000, areaId: area.id } }));
  await reversible("deleting an entry with a receipt and a linked debt", "delete", "Transaction", () =>
    db.transaction.delete({ where: { id: tx.id } }));
  await reversible("paying an installment", "pay", "Transaction", pay(occ[0].id, installment.id));

  await pay(occ[0].id, installment.id)();
  await reversible("deleting a plan that has a recorded payment", "delete", "Plan", () =>
    db.plan.delete({ where: { id: installment.id } }));
  await reversible("changing a plan's length (rebuilds its schedule)", "update", "Plan", async () => {
    await db.plan.update({ where: { id: installment.id }, data: { count: 9 } });
    await rescheduleUnpaid(installment.id);
  });
  await reversible("splitting a series (this and future)", "update", "Occurrence", () =>
    applyPlanEdit({ occurrenceId: rentOcc[5].id, scope: "this_and_future", fields: { amount: 400 } }));
  await reversible("editing a whole series", "update", "Occurrence", () =>
    applyPlanEdit({ occurrenceId: rentOcc[5].id, scope: "all", fields: { amount: 450, accountId: card.id } }));
  await reversible("deleting this and future", "delete", "Occurrence", () =>
    applyPlanDelete({ occurrenceId: rentOcc[5].id, scope: "this_and_future" }));
  await reversible("deleting a person and their debts", "delete", "Person", () =>
    db.person.delete({ where: { id: person.id } }));
  await reversible("adding an account", "create", "Account", () =>
    db.account.create({ data: { workspaceId: ws, name: "New" } }));

  console.log("\nStacked changes");
  const start = await state();
  await act("update", "Transaction", () => db.transaction.update({ where: { id: tx.id }, data: { amount: 1 } }));
  const first = await newest();
  await act("update", "Transaction", () => db.transaction.update({ where: { id: tx.id }, data: { amount: 2 } }));
  const between = await state();
  await act("update", "Plan", () => db.plan.update({ where: { id: rent.id }, data: { title: "House" } }));
  const chain = await undoPlan(ws, first);
  check("undoing the first edit takes the second with it, not the unrelated one", chain?.length === 2, `got ${chain?.length}`);
  await undoTo(ws, null, first);
  check("the amount is back to the start", (await db.transaction.findUniqueOrThrow({ where: { id: tx.id } })).amount === 5000);
  check("the unrelated plan edit survived", (await db.plan.findUniqueOrThrow({ where: { id: rent.id } })).title === "House");
  await db.plan.update({ where: { id: rent.id }, data: { title: "Rent" } });
  check("nothing else moved", (await state()) === start && between !== start);

  console.log("\nLimits");
  await act("create", "Account", () => db.account.create({ data: { workspaceId: ws, name: "Used" } }));
  const made = await newest();
  const used = await db.account.findFirstOrThrow({ where: { workspaceId: ws, name: "Used" } });
  await act("create", "Transaction", () => db.transaction.create({
    data: { workspaceId: ws, type: "expense", date: "2026-02-01", amount: 1, currency: "JOD", baseAmount: 1, accountId: used.id },
  }));
  const guard = await state();
  const refused = await undoTo(ws, null, made);
  check("an account with entries on it can't be un-created", !refused.ok);
  check("and the refusal changed nothing", (await state()) === guard);
  const count = await db.changeSet.count({ where: { workspaceId: ws } });
  await act("update", "Transaction", async () => {});
  check("saving without changing anything records nothing", (await db.changeSet.count({ where: { workspaceId: ws } })) === count);
  const other = await db.workspace.create({ data: { name: "Someone else" } });
  check("another workspace can't undo your changes", !(await undoTo(other.id, null, made)).ok);

  const entry = await getHistory(ws, { entity: "Transaction", rowIds: [tx.id] });
  check("an entry's own history lists its edits", entry.some((e) => e.fields.some((f) => f.field === "amount")));

  console.log(`\n${passed} passed, ${failed} failed\n`);
  if (failed) process.exit(1);
}

main()
  .catch((error) => { console.error(error); process.exit(1); })
  .finally(() => db.$disconnect());
