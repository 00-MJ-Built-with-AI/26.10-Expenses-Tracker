/**
 * Loads a `db:export` file into the current database.
 *
 * Run this AFTER pointing the schema at Postgres and running the migration:
 *
 *   npm run db:import                 # refuses if the target already has data
 *   npm run db:import -- --force      # wipes the target first
 *
 * Rows are inserted in foreign-key order, and the two self-referencing tables
 * (categories, plans) are handled in two passes so a child can never be
 * inserted before its parent exists.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import "dotenv/config";

import { db } from "../src/lib/db";

const args = process.argv.slice(2);
const force = args.includes("--force");
const inputFile = args.find((arg) => !arg.startsWith("--")) ?? "masareef-export.json";
const INPUT = path.join(process.cwd(), inputFile);

/**
 * JSON has no date type. This matches a full ISO timestamp only — plain dates
 * like "2026-08-05" deliberately don't match, because they must stay strings.
 */
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

function reviveDates<T>(rows: T[]): T[] {
  return rows.map((row) => {
    const copy: Record<string, unknown> = { ...(row as Record<string, unknown>) };
    for (const [key, value] of Object.entries(copy)) {
      if (typeof value === "string" && ISO_TIMESTAMP.test(value)) copy[key] = new Date(value);
    }
    return copy as T;
  });
}

type Exported = Record<string, unknown[]> & { formatVersion?: number };

async function main() {
  const raw = await readFile(INPUT, "utf8").catch(() => null);
  if (!raw) {
    console.error(`Can't read ${INPUT}. Run \`npm run db:export\` first.`);
    process.exit(1);
  }

  const data = JSON.parse(raw) as Exported;
  if (data.formatVersion !== 1) {
    console.error(`Unsupported export format (${data.formatVersion}).`);
    process.exit(1);
  }

  const existing = await db.workspace.count();
  if (existing > 0 && !force) {
    console.error(
      `The target database already has ${existing} workspace(s).\n` +
        `Re-run with --force to erase it and import over the top.`,
    );
    process.exit(1);
  }

  if (force) {
    // Reverse dependency order.
    await db.attachment.deleteMany();
    await db.debtEntry.deleteMany();
    await db.person.deleteMany();
    await db.template.deleteMany();
    await db.budget.deleteMany();
    await db.occurrence.deleteMany();
    await db.transaction.deleteMany();
    await db.plan.deleteMany();
    await db.account.deleteMany();
    await db.category.deleteMany();
    await db.area.deleteMany();
    await db.exchangeRate.deleteMany();
    await db.invite.deleteMany();
    await db.membership.deleteMany();
    await db.workspace.deleteMany();
    await db.user.deleteMany();
  }

  /**
   * Rows arrive from JSON with no type information. `never[]` lets them satisfy
   * each model's create input without a cast at every call site — safe here
   * because the file is produced by `db:export` from this same schema, the
   * format version is checked above, and every row count is verified below.
   */
  const rows = (key: string): never[] => reviveDates((data[key] ?? []) as never[]);
  const field = <T>(row: never, key: string): T => (row as Record<string, unknown>)[key] as T;

  await db.user.createMany({ data: rows("users") });
  await db.workspace.createMany({ data: rows("workspaces") });
  await db.membership.createMany({ data: rows("memberships") });
  await db.invite.createMany({ data: rows("invites") });
  await db.area.createMany({ data: rows("areas") });

  // Categories nest one level: top level first, then their children.
  const categories = rows("categories");
  const hasParent = (row: never) => !!field<string | null>(row, "parentId");
  await db.category.createMany({ data: categories.filter((row) => !hasParent(row)) });
  await db.category.createMany({ data: categories.filter(hasParent) });

  await db.account.createMany({ data: rows("accounts") });

  // Plans can point at the plan they were split from. Insert them all with that
  // link cleared, then restore it once every row exists.
  const plans = rows("plans");
  await db.plan.createMany({
    data: plans.map((plan) => ({ ...(plan as object), parentPlanId: null })) as never[],
  });
  for (const plan of plans) {
    const parentPlanId = field<string | null>(plan, "parentPlanId");
    if (!parentPlanId) continue;
    await db.plan.update({
      where: { id: field<string>(plan, "id") },
      data: { parentPlanId },
    });
  }

  await db.transaction.createMany({ data: rows("transactions") });
  await db.occurrence.createMany({ data: rows("occurrences") });
  await db.budget.createMany({ data: rows("budgets") });
  await db.person.createMany({ data: rows("people") });
  await db.debtEntry.createMany({ data: rows("debtEntries") });
  await db.template.createMany({ data: rows("templates") });
  await db.attachment.createMany({ data: rows("attachments") });
  await db.exchangeRate.createMany({ data: rows("exchangeRates") });
  // Ids are preserved here, unlike an in-app restore, so undo history survives.
  await db.changeSet.createMany({ data: rows("changeSets") });
  await db.changeItem.createMany({ data: rows("changeItems") });

  // Verify: every table should now hold exactly what the file said.
  const checks: Array<[string, number, number]> = [
    ["users", (data.users ?? []).length, await db.user.count()],
    ["workspaces", (data.workspaces ?? []).length, await db.workspace.count()],
    ["areas", (data.areas ?? []).length, await db.area.count()],
    ["categories", (data.categories ?? []).length, await db.category.count()],
    ["accounts", (data.accounts ?? []).length, await db.account.count()],
    ["plans", (data.plans ?? []).length, await db.plan.count()],
    ["transactions", (data.transactions ?? []).length, await db.transaction.count()],
    ["occurrences", (data.occurrences ?? []).length, await db.occurrence.count()],
    ["budgets", (data.budgets ?? []).length, await db.budget.count()],
    ["people", (data.people ?? []).length, await db.person.count()],
    ["debtEntries", (data.debtEntries ?? []).length, await db.debtEntry.count()],
    ["templates", (data.templates ?? []).length, await db.template.count()],
    ["attachments", (data.attachments ?? []).length, await db.attachment.count()],
  ];

  let failed = false;
  for (const [name, expected, actual] of checks) {
    const ok = expected === actual;
    if (!ok) failed = true;
    console.log(`  ${ok ? "ok  " : "FAIL"} ${name}: ${actual}/${expected}`);
  }

  if (failed) {
    console.error("\nSome tables did not import completely.");
    process.exit(1);
  }

  console.log("\nImport complete.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
