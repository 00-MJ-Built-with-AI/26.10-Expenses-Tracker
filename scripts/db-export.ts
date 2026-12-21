/**
 * Dumps the whole database to a single JSON file.
 *
 * Run this while still on SQLite, BEFORE switching the schema to Postgres:
 *
 *   npm run db:export
 *
 * Prisma 7 generates a client for one database provider at a time, so a single
 * process can't talk to SQLite and Postgres at once. Going via a file sidesteps
 * that entirely — and leaves you with a complete, readable backup either way.
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";
import "dotenv/config";

import { db } from "../src/lib/db";

const OUTPUT = path.join(process.cwd(), process.argv[2] ?? "masareef-export.json");

async function main() {
  const data = {
    exportedAt: new Date().toISOString(),
    // Bumped if the shape ever changes, so an old file can't be imported silently.
    formatVersion: 1,
    users: await db.user.findMany(),
    workspaces: await db.workspace.findMany(),
    memberships: await db.membership.findMany(),
    invites: await db.invite.findMany(),
    areas: await db.area.findMany(),
    categories: await db.category.findMany(),
    accounts: await db.account.findMany(),
    plans: await db.plan.findMany(),
    transactions: await db.transaction.findMany(),
    occurrences: await db.occurrence.findMany(),
    budgets: await db.budget.findMany(),
    people: await db.person.findMany(),
    debtEntries: await db.debtEntry.findMany(),
    templates: await db.template.findMany(),
    attachments: await db.attachment.findMany(),
    exchangeRates: await db.exchangeRate.findMany(),
    changeSets: await db.changeSet.findMany(),
    changeItems: await db.changeItem.findMany(),
  };

  await writeFile(OUTPUT, JSON.stringify(data, null, 2), "utf8");

  const counts = Object.entries(data)
    .filter(([, value]) => Array.isArray(value))
    .map(([key, value]) => `${key}: ${(value as unknown[]).length}`)
    .join("\n  ");

  console.log(`Wrote ${OUTPUT}\n  ${counts}`);

  if (data.attachments.length > 0) {
    console.log(
      `\nNote: ${data.attachments.length} receipt file(s) are NOT in this file.\n` +
        `Copy the uploads/ folder across, or run: npm run db:migrate-files`,
    );
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
