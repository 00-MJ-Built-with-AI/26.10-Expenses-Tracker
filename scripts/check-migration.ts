/**
 * Round-trip test for db:export / db:import.
 *
 * The risky parts of a migration are foreign-key ordering and the two
 * self-referencing tables (a category inside a group, a plan split off another
 * plan). Real data may contain none of those, so this builds a fixture that
 * contains all of them, then checks they survive the trip.
 *
 * Driven by `npm run check:migration`, which runs it twice against two
 * throwaway databases:
 *
 *   tsx scripts/check-migration.ts fixture   # against the source database
 *   tsx scripts/check-migration.ts verify    # against the imported database
 */

import "dotenv/config";
import { db } from "../src/lib/db";
import { materializePlan, applyPlanEdit } from "../src/lib/plans/service";

const mode = process.argv[2];

async function buildFixture() {
  const user = await db.user.create({
    data: { email: "fixture@example.test", name: "Fixture", passwordHash: "x" },
  });

  const workspace = await db.workspace.create({
    data: {
      name: "Fixture Workspace",
      currency: "JOD",
      members: { create: { userId: user.id, role: "owner" } },
    },
  });

  await db.invite.create({
    data: {
      workspaceId: workspace.id,
      email: "",
      role: "editor",
      token: "fixture-token",
      expiresAt: new Date(Date.now() + 86_400_000),
      createdById: user.id,
    },
  });

  const area = await db.area.create({
    data: { workspaceId: workspace.id, name: "Fixture Area" },
  });

  // A group with a child inside it — the self-reference on Category.
  const parentCategory = await db.category.create({
    data: { workspaceId: workspace.id, name: "Fixture Group" },
  });
  const childCategory = await db.category.create({
    data: { workspaceId: workspace.id, name: "Fixture Child", parentId: parentCategory.id },
  });

  const account = await db.account.create({
    data: { workspaceId: workspace.id, name: "Fixture Account", currency: "JOD" },
  });

  await db.exchangeRate.create({
    data: {
      workspaceId: workspace.id,
      fromCurrency: "USD",
      toCurrency: "JOD",
      rate: 0.709,
      date: "2026-01-01",
    },
  });

  const plan = await db.plan.create({
    data: {
      workspaceId: workspace.id,
      kind: "recurring",
      txType: "expense",
      title: "Fixture Rent",
      accountId: account.id,
      areaId: area.id,
      categoryId: childCategory.id,
      currency: "JOD",
      amount: 50_000,
      freq: "monthly",
      interval: 1,
      startDate: "2026-01-15",
      count: 12,
      status: "active",
      seriesId: crypto.randomUUID(),
    },
  });
  await materializePlan(plan.id, 36);

  // Split the series — this is what produces a plan with parentPlanId set.
  const pivot = await db.occurrence.findFirstOrThrow({
    where: { planId: plan.id, seq: 4 },
  });
  await applyPlanEdit({
    occurrenceId: pivot.id,
    scope: "this_and_future",
    fields: { amount: 60_000 },
  });

  // A paid occurrence, so Occurrence -> Transaction is exercised too.
  const first = await db.occurrence.findFirstOrThrow({ where: { planId: plan.id, seq: 1 } });
  const transaction = await db.transaction.create({
    data: {
      workspaceId: workspace.id,
      type: "expense",
      amount: 50_000,
      currency: "JOD",
      baseAmount: 50_000,
      date: "2026-01-15",
      accountId: account.id,
      areaId: area.id,
      categoryId: childCategory.id,
      planId: plan.id,
      createdById: user.id,
    },
  });
  await db.occurrence.update({
    where: { id: first.id },
    data: { status: "paid", transactionId: transaction.id, paidAt: new Date() },
  });

  await db.attachment.create({
    data: {
      workspaceId: workspace.id,
      transactionId: transaction.id,
      fileName: "fixture.png",
      mimeType: "image/png",
      size: 10,
      storageKey: "fixture-key.png",
    },
  });

  await db.budget.create({
    data: { workspaceId: workspace.id, scope: "category", categoryId: parentCategory.id, amount: 200_000 },
  });

  const person = await db.person.create({
    data: { workspaceId: workspace.id, name: "Fixture Person" },
  });
  await db.debtEntry.create({
    data: {
      workspaceId: workspace.id,
      personId: person.id,
      direction: "lent",
      amount: 30_000,
      date: "2026-02-01",
      transactionId: transaction.id,
    },
  });

  await db.template.create({
    data: {
      workspaceId: workspace.id,
      title: "Fixture Template",
      accountId: account.id,
      categoryId: childCategory.id,
      amount: 2_500,
    },
  });

  const counts = {
    plans: await db.plan.count(),
    splitPlans: await db.plan.count({ where: { parentPlanId: { not: null } } }),
    occurrences: await db.occurrence.count(),
    childCategories: await db.category.count({ where: { parentId: { not: null } } }),
  };
  console.log("Fixture built:", counts);
}

let failed = 0;

function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`  ${ok ? "ok  " : "FAIL"} ${label} — got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
}

async function verify() {
  console.log("Verifying the imported database");

  check("users", await db.user.count(), 1);
  check("workspaces", await db.workspace.count(), 1);
  check("memberships", await db.membership.count(), 1);
  check("invites", await db.invite.count(), 1);
  check("areas", await db.area.count(), 1);
  check("categories", await db.category.count(), 2);
  check("accounts", await db.account.count(), 1);
  check("budgets", await db.budget.count(), 1);
  check("people", await db.person.count(), 1);
  check("debt entries", await db.debtEntry.count(), 1);
  check("templates", await db.template.count(), 1);
  check("attachments", await db.attachment.count(), 1);
  check("exchange rates", await db.exchangeRate.count(), 1);

  // The self-references — the whole reason this test exists.
  check("category kept its parent", await db.category.count({ where: { parentId: { not: null } } }), 1);
  check("plan kept its parentPlanId", await db.plan.count({ where: { parentPlanId: { not: null } } }), 1);

  // Split series: 3 occurrences on the original, 9 on the new plan.
  check("plans", await db.plan.count(), 2);
  check("occurrences", await db.occurrence.count(), 12);

  const paid = await db.occurrence.findFirst({ where: { status: "paid" } });
  check("paid occurrence still links its transaction", !!paid?.transactionId, true);
  check("paidAt survived as a real date", paid?.paidAt instanceof Date, true);

  const debt = await db.debtEntry.findFirstOrThrow();
  check("debt still links its transaction", !!debt.transactionId, true);

  const transaction = await db.transaction.findFirstOrThrow();
  check("transaction date is still a plain string", typeof transaction.date, "string");
  check("transaction date value", transaction.date, "2026-01-15");
  check("createdAt survived as a real date", transaction.createdAt instanceof Date, true);

  console.log(failed === 0 ? "\nAll checks passed.\n" : `\n${failed} check(s) failed.\n`);
  if (failed > 0) process.exit(1);
}

async function main() {
  if (mode === "fixture") await buildFixture();
  else if (mode === "verify") await verify();
  else {
    console.error("Usage: check-migration.ts fixture|verify");
    process.exit(1);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
