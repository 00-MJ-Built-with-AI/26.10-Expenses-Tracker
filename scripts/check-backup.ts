/**
 * Proves that the Settings → Download / Restore backup really does carry
 * everything, because restoring is destructive: it wipes the workspace and
 * writes the file over it. Anything the file forgot is gone for good.
 *
 * Two independent checks, because they fail in different ways:
 *
 *  1. COVERAGE, read straight from prisma/schema.prisma. Every table that
 *     belongs to a workspace must appear in the backup, and every column of
 *     those tables must appear on the exported rows. This is the check that
 *     catches the next column someone adds and forgets — it needs no fixture
 *     and cannot be fooled by test data that happens to leave a field null.
 *
 *  2. ROUND TRIP against a fixture that deliberately contains the hard cases:
 *     a category nested in a group, a plan split off another plan, a paid
 *     occurrence wired to its transaction, a transfer between two accounts, a
 *     foreign-currency entry, debts in both directions with all three dates,
 *     and a real receipt file. Export it, restore it into a second workspace,
 *     and compare every field of every row.
 *
 * Driven by `npm run check:backup`, which points it at a throwaway database.
 */

import "dotenv/config";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { db } from "../src/lib/db";
import { buildBackup, restoreBackup, validateBackup, BACKUP_VERSION } from "../src/lib/backup";
import { backUpTo, getBackupStatus } from "../src/lib/auto-backup";
import { dayOfBackup } from "../src/lib/backup-name";
import { undoTo, withHistory } from "../src/lib/history";
import { deleteStoredFile, storeFile } from "../src/lib/storage";

let failed = 0;
let passed = 0;

function check(label: string, actual: unknown, expected: unknown) {
  const ok = Object.is(actual, expected);
  if (ok) {
    passed += 1;
    console.log(`  ok   ${label}`);
  } else {
    failed += 1;
    console.log(`  FAIL ${label}\n         expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function ok(label: string, condition: boolean) {
  check(label, condition, true);
}

// ───────────────────────────────────────────────────────────
// 1. Coverage, from the schema itself
// ───────────────────────────────────────────────────────────

/** Model name → the key it is stored under in the backup file. */
const MODEL_TO_KEY: Record<string, string> = {
  Area: "areas",
  Category: "categories",
  Account: "accounts",
  Plan: "plans",
  Transaction: "transactions",
  Occurrence: "occurrences",
  Budget: "budgets",
  Person: "people",
  DebtEntry: "debtEntries",
  Template: "templates",
  Attachment: "attachments",
  ExchangeRate: "exchangeRates",
  ChangeSet: "changeSets",
};

/**
 * Tables a workspace owns that are deliberately left out, with the reason.
 * Listing them here rather than ignoring them silently means a future reader
 * has to agree with the decision instead of discovering it.
 */
const DELIBERATELY_EXCLUDED: Record<string, string> = {
  Membership: "people and their roles survive a restore rather than being replaced",
  Invite: "an invitation is a live token, not data worth restoring",
};

/** Columns that must not travel, with the reason. */
const EXCLUDED_COLUMNS: Record<string, string> = {
  workspaceId: "remapped to the destination workspace",
};

type Model = { name: string; fields: Array<{ name: string; type: string; isRelation: boolean }> };

function parseSchema(): Model[] {
  const source = readFileSync(path.join(process.cwd(), "prisma", "schema.prisma"), "utf8");
  const models: Model[] = [];

  for (const match of source.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
    const [, name, body] = match;
    const fields: Model["fields"] = [];

    for (const rawLine of body.split("\n")) {
      const line = rawLine.trim();
      if (!line || line.startsWith("//") || line.startsWith("///") || line.startsWith("@@")) continue;

      const field = line.match(/^(\w+)\s+(\w+)(\[\])?(\?)?/);
      if (!field) continue;

      const [, fieldName, type, list] = field;
      // A relation is either a list, or a scalar-typed field whose type is
      // another model. The foreign-key columns themselves are plain scalars and
      // do have to be in the backup.
      const isRelation = Boolean(list) || /^[A-Z]/.test(type);
      fields.push({ name: fieldName, type, isRelation });
    }

    models.push({ name, fields });
  }

  return models;
}

function checkCoverage(backup: Awaited<ReturnType<typeof buildBackup>>) {
  console.log("\n1/2  Coverage against prisma/schema.prisma");

  const models = parseSchema();
  const workspaceScoped = models.filter((model) =>
    model.fields.some((field) => field.name === "workspaceId"),
  );

  ok("the schema parsed and has workspace-scoped models", workspaceScoped.length > 0);

  for (const model of workspaceScoped) {
    if (model.name in DELIBERATELY_EXCLUDED) {
      console.log(`  skip ${model.name} — ${DELIBERATELY_EXCLUDED[model.name]}`);
      continue;
    }

    const key = MODEL_TO_KEY[model.name];
    if (!key) {
      failed += 1;
      console.log(
        `  FAIL ${model.name} is workspace-scoped but the backup has no section for it.\n` +
          `         Add it to buildBackup/restoreBackup, or to DELIBERATELY_EXCLUDED with a reason.`,
      );
      continue;
    }

    const rows = (backup as unknown as Record<string, unknown>)[key];
    if (!Array.isArray(rows)) {
      failed += 1;
      console.log(`  FAIL backup.${key} is missing or not an array`);
      continue;
    }

    ok(`${model.name} → backup.${key} has rows to inspect`, rows.length > 0);
    if (rows.length === 0) continue;

    // Every scalar column of the model must appear on every exported row.
    // Checking all rows, not just the first, catches a column that only some
    // code paths populate.
    const expected = model.fields
      .filter((field) => !field.isRelation)
      .map((field) => field.name)
      .filter((name) => !(name in EXCLUDED_COLUMNS));

    const missing = new Set<string>();
    for (const row of rows as Array<Record<string, unknown>>) {
      for (const column of expected) {
        if (!(column in row)) missing.add(column);
      }
    }

    check(
      `${model.name}: every column is exported`,
      missing.size === 0 ? "none missing" : `missing ${[...missing].join(", ")}`,
      "none missing",
    );
  }
}

// ───────────────────────────────────────────────────────────
// 2. Round trip
// ───────────────────────────────────────────────────────────

const RECEIPT_BYTES = Buffer.from("fixture-receipt-contents");
const storageKeys: string[] = [];

async function buildFixture() {
  const user = await db.user.create({
    data: { email: "backup-check@example.test", name: "Backup Check", passwordHash: "x" },
  });

  const source = await db.workspace.create({
    data: {
      name: "Source Workspace",
      currency: "JOD",
      locale: "ar",
      monthStartDay: 25,
      horizonMonths: 18,
      members: { create: { userId: user.id, role: "owner" } },
    },
  });

  const area = await db.area.create({
    data: { workspaceId: source.id, name: "MJ", nameAr: "محمد", sortOrder: 3 },
  });

  await db.workspace.update({ where: { id: source.id }, data: { defaultAreaId: area.id, everydaySpending: 350_000 } });

  // A group with a child inside it — the self-reference on Category.
  const group = await db.category.create({
    data: { workspaceId: source.id, name: "Utilities" },
  });
  const category = await db.category.create({
    data: { workspaceId: source.id, name: "Electricity", parentId: group.id },
  });

  const cash = await db.account.create({
    data: { workspaceId: source.id, name: "Cash", type: "cash", currency: "JOD" },
  });
  const card = await db.account.create({
    data: {
      workspaceId: source.id,
      name: "Visa",
      shortName: "V",
      type: "card",
      currency: "USD",
      openingBalance: -50_00,
      creditLimit: 1_000_00,
      statementDay: 25,
      dueDay: 5,
    },
  });

  await db.exchangeRate.create({
    data: {
      workspaceId: source.id,
      fromCurrency: "USD",
      toCurrency: "JOD",
      rate: 0.709,
      date: "2026-01-01",
    },
  });

  const expense = await db.transaction.create({
    data: {
      workspaceId: source.id,
      type: "expense",
      date: "2026-01-15",
      amount: 12_500,
      currency: "JOD",
      baseAmount: 12_500,
      accountId: cash.id,
      areaId: area.id,
      categoryId: category.id,
      payee: "JEPCO",
      note: "January bill",
      createdById: user.id,
    },
  });

  // A transfer, so both account relations on Transaction are exercised.
  await db.transaction.create({
    data: {
      workspaceId: source.id,
      type: "transfer",
      date: "2026-01-20",
      amount: 100_000,
      currency: "JOD",
      baseAmount: 100_000,
      accountId: cash.id,
      toAccountId: card.id,
    },
  });

  // A foreign-currency entry, so fxRate and a differing baseAmount travel.
  await db.transaction.create({
    data: {
      workspaceId: source.id,
      type: "expense",
      date: "2026-02-01",
      amount: 20_00,
      currency: "USD",
      fxRate: 0.709,
      baseAmount: 14_180,
      accountId: card.id,
    },
  });

  const parentPlan = await db.plan.create({
    data: {
      workspaceId: source.id,
      kind: "recurring",
      title: "Rent",
      titleAr: "الإيجار",
      accountId: cash.id,
      areaId: area.id,
      categoryId: category.id,
      amount: 300_000,
      amountMode: "variable",
      freq: "monthly",
      interval: 1,
      byMonthDays: "[1]",
      startDate: "2026-01-01",
      endDate: "2026-06-01",
      seriesId: crypto.randomUUID(),
    },
  });

  // A plan split off another plan — the self-reference on Plan.
  const splitPlan = await db.plan.create({
    data: {
      workspaceId: source.id,
      kind: "recurring",
      title: "Rent (new amount)",
      accountId: cash.id,
      amount: 320_000,
      freq: "monthly",
      startDate: "2026-07-01",
      seriesId: parentPlan.seriesId,
      parentPlanId: parentPlan.id,
    },
  });

  const installment = await db.plan.create({
    data: {
      workspaceId: source.id,
      kind: "installment",
      title: "Piano",
      accountId: card.id,
      amount: 50_000,
      totalAmount: 600_000,
      downPayment: 100_000,
      feeAmount: 5_000,
      freq: "monthly",
      startDate: "2026-01-05",
      count: 12,
      status: "completed",
      seriesId: crypto.randomUUID(),
    },
  });

  // A paid occurrence wired to its transaction, and a hand-edited one.
  await db.occurrence.create({
    data: {
      workspaceId: source.id,
      planId: parentPlan.id,
      seq: 1,
      dueDate: "2026-01-01",
      plannedAmount: 300_000,
      status: "paid",
      transactionId: expense.id,
      paidAt: new Date("2026-01-15T09:00:00.000Z"),
    },
  });
  await db.occurrence.create({
    data: {
      workspaceId: source.id,
      planId: parentPlan.id,
      seq: 2,
      dueDate: "2026-02-03",
      plannedAmount: 310_000,
      status: "due",
      isException: true,
      overrideAmount: 310_000,
      overrideAccountId: card.id,
      overrideAreaId: area.id,
      overrideCategoryId: category.id,
      overridePayee: "Landlord",
      overrideNote: "agreed increase",
    },
  });
  await db.occurrence.create({
    data: {
      workspaceId: source.id,
      planId: installment.id,
      seq: 1,
      dueDate: "2026-01-05",
      plannedAmount: 100_000,
      status: "skipped",
    },
  });
  await db.occurrence.create({
    data: {
      workspaceId: source.id,
      planId: splitPlan.id,
      seq: 1,
      dueDate: "2026-07-01",
      plannedAmount: 320_000,
    },
  });

  await db.budget.create({
    data: {
      workspaceId: source.id,
      scope: "category",
      categoryId: category.id,
      amount: 200_000,
      period: "monthly",
      startMonth: "2026-01",
      rollover: true,
    },
  });
  await db.budget.create({
    data: { workspaceId: source.id, scope: "area", areaId: area.id, amount: 900_000 },
  });

  const person = await db.person.create({
    data: { workspaceId: source.id, name: "Ahmad", phone: "0790000000", note: "cousin" },
  });

  // Both directions with the same person, which is the whole point of keeping
  // them apart, plus every one of the three dates.
  await db.debtEntry.create({
    data: {
      workspaceId: source.id,
      personId: person.id,
      direction: "lent",
      amount: 50_000,
      date: "2026-01-10",
      dueDate: "2026-03-10",
      note: "till payday",
      transactionId: expense.id,
      accountId: card.id,
      areaId: area.id,
    },
  });
  await db.debtEntry.create({
    data: {
      workspaceId: source.id,
      personId: person.id,
      direction: "borrowed",
      amount: 120_000,
      settledAmount: 120_000,
      date: "2025-11-01",
      dueDate: "2026-01-01",
      settledDate: "2025-12-20",
    },
  });

  await db.template.create({
    data: {
      workspaceId: source.id,
      title: "Fuel",
      titleAr: "بنزين",
      txType: "expense",
      amount: 20_000,
      accountId: cash.id,
      areaId: area.id,
      categoryId: category.id,
      note: "full tank",
      icon: "fuel",
      useCount: 7,
    },
  });

  const key = await storeFile(
    RECEIPT_BYTES.buffer.slice(
      RECEIPT_BYTES.byteOffset,
      RECEIPT_BYTES.byteOffset + RECEIPT_BYTES.byteLength,
    ) as ArrayBuffer,
    "image/png",
  );
  storageKeys.push(key);
  await db.attachment.create({
    data: {
      workspaceId: source.id,
      transactionId: expense.id,
      fileName: "receipt.png",
      mimeType: "image/png",
      size: RECEIPT_BYTES.byteLength,
      storageKey: key,
    },
  });

  // A repayment pointing at its debt, and a change made through the history so
  // there is something to undo on the other side.
  const debt = await db.debtEntry.findFirstOrThrow({ where: { workspaceId: source.id, direction: "borrowed" } });
  await db.transaction.create({
    data: {
      workspaceId: source.id, type: "expense", date: "2025-12-20", amount: 120_000, currency: "JOD",
      baseAmount: 120_000, accountId: cash.id, payee: "Ahmad", debtId: debt.id,
    },
  });
  await withHistory({ workspaceId: source.id, userId: user.id, verb: "delete", entity: "Plan" }, async () => {
    await db.plan.delete({ where: { id: splitPlan.id } });
    return { ok: true };
  });

  const target = await db.workspace.create({
    data: {
      name: "Target Workspace",
      currency: "USD",
      members: { create: { userId: user.id, role: "owner" } },
    },
  });

  return { sourceId: source.id, targetId: target.id };
}

/** Everything that identifies a row, minus the ids that are meant to change. */
const VOLATILE = new Set(["id", "workspaceId", "createdById", "storageKey"]);

function fingerprint(row: Record<string, unknown>): string {
  const entries: Array<[string, unknown]> = Object.entries(row)
    .filter(([key]) => !VOLATILE.has(key))
    .filter(([key]) => !key.endsWith("Id"))
    .map(([key, value]) => [key, value instanceof Date ? value.toISOString() : value]);
  entries.sort((a, b) => a[0].localeCompare(b[0]));
  return JSON.stringify(entries);
}

async function roundTrip(
  sourceId: string,
  targetId: string,
  backup: Awaited<ReturnType<typeof buildBackup>>,
) {
  console.log("\n2/2  Round trip: export a fixture, restore it into a second workspace");

  check("the file declares the current format version", backup.formatVersion, BACKUP_VERSION);
  ok("the app's own validator accepts it", validateBackup(backup));
  ok("no receipt was skipped", backup.skippedFiles.length === 0);
  check("the receipt's bytes are embedded", Object.keys(backup.files).length, 1);

  // Survives the trip through a file, which is how it actually travels.
  const reparsed: unknown = JSON.parse(JSON.stringify(backup));
  ok("it still validates after a JSON round trip", validateBackup(reparsed));
  if (!validateBackup(reparsed)) return;

  const summary = await restoreBackup(targetId, reparsed);

  check("no attachment was dropped for want of its bytes", summary.attachmentsWithoutFiles, 0);
  check("the receipt was written back", summary.filesRestored, 1);

  // Every count the export recorded must come back.
  for (const [key, count] of Object.entries(backup.counts)) {
    if (key === "changeItems") {
      const landed = await db.changeItem.count({ where: { changeSet: { workspaceId: targetId } } });
      check(`changeItems: ${count} exported, ${landed} restored`, landed, count);
      continue;
    }
    const rows = await (db as unknown as Record<string, { count: (args: unknown) => Promise<number> }>)[
      ({
        areas: "area",
        categories: "category",
        accounts: "account",
        plans: "plan",
        transactions: "transaction",
        occurrences: "occurrence",
        budgets: "budget",
        people: "person",
        debtEntries: "debtEntry",
        templates: "template",
        attachments: "attachment",
        exchangeRates: "exchangeRate",
        changeSets: "changeSet",
      } as Record<string, string>)[key]
    ].count({ where: { workspaceId: targetId } });
    check(`${key}: ${count} exported, ${rows} restored`, rows, count);
  }

  check(
    "workspace settings came across",
    JSON.stringify(
      await db.workspace.findUniqueOrThrow({
        where: { id: targetId },
        select: { name: true, currency: true, locale: true, monthStartDay: true, horizonMonths: true },
      }),
    ),
    JSON.stringify({
      name: "Source Workspace",
      currency: "JOD",
      locale: "ar",
      monthStartDay: 25,
      horizonMonths: 18,
    }),
  );

  // Field-by-field comparison of every row in every table.
  const tables = [
    ["areas", "area"],
    ["categories", "category"],
    ["accounts", "account"],
    ["plans", "plan"],
    ["transactions", "transaction"],
    ["occurrences", "occurrence"],
    ["budgets", "budget"],
    ["people", "person"],
    ["debtEntries", "debtEntry"],
    ["templates", "template"],
    ["exchangeRates", "exchangeRate"],
  ] as const;

  for (const [, delegate] of tables) {
    const client = db as unknown as Record<
      string,
      { findMany: (args: unknown) => Promise<Array<Record<string, unknown>>> }
    >;
    const before = await client[delegate].findMany({ where: { workspaceId: sourceId } });
    const after = await client[delegate].findMany({ where: { workspaceId: targetId } });

    const left = before.map(fingerprint).sort();
    const right = after.map(fingerprint).sort();

    const onlyBefore = left.filter((row) => !right.includes(row));
    check(
      `${delegate}: every row came back identical`,
      onlyBefore.length === 0 ? "identical" : `${onlyBefore.length} row(s) changed: ${onlyBefore[0]}`,
      "identical",
    );
  }

  // Relationships, which fingerprints deliberately ignore.
  const restoredCategories = await db.category.findMany({ where: { workspaceId: targetId } });
  const child = restoredCategories.find((c) => c.name === "Electricity");
  const parent = restoredCategories.find((c) => c.name === "Utilities");
  ok("a nested category still points at its group", child?.parentId === parent?.id);
  ok("a top-level category has no parent", parent?.parentId === null);


  const paid = await db.occurrence.findFirst({
    where: { workspaceId: targetId, status: "paid" },
    include: { transaction: true },
  });
  ok("a paid occurrence still links its transaction", !!paid?.transaction);
  ok("paidAt survived as a real date", paid?.paidAt instanceof Date);
  check("the linked transaction is the right one", paid?.transaction?.payee, "JEPCO");

  const exception = await db.occurrence.findFirst({
    where: { workspaceId: targetId, isException: true },
  });
  ok("a hand-edited occurrence kept its override account", !!exception?.overrideAccountId);
  check("and its overridden payee", exception?.overridePayee, "Landlord");

  const debts = await db.debtEntry.findMany({
    where: { workspaceId: targetId },
    orderBy: { date: "asc" },
  });
  check("both directions of the same person's debt came back", debts.length, 2);
  check("the settled one kept the day it was paid back", debts[0]?.settledDate, "2025-12-20");
  check("and the open one kept the day it's due back", debts[1]?.dueDate, "2026-03-10");
  ok("a debt still links the transaction it came from", !!debts[1]?.transactionId);
  const debtLinks = await db.debtEntry.findFirst({
    where: { workspaceId: targetId, note: "till payday" },
    include: { account: true, area: true },
  });
  check("a debt kept its account", debtLinks?.account?.workspaceId, targetId);
  check("and its area", debtLinks?.area?.workspaceId, targetId);
  const restoredWorkspace = await db.workspace.findUniqueOrThrow({ where: { id: targetId } });
  check("the default area points at the restored area", restoredWorkspace.defaultAreaId, debtLinks?.areaId);
  check("everyday spending came along", restoredWorkspace.everydaySpending, 350_000);

  const restoredTransactions = await db.transaction.findMany({ where: { workspaceId: targetId } });
  const january = restoredTransactions.find((t) => t.payee === "JEPCO");
  check("a plain date is still a plain string", typeof january?.date, "string");
  check("and still the same day", january?.date, "2026-01-15");
  ok(
    "createdAt is the original, not the day of the restore",
    january?.createdAt instanceof Date && january.createdAt.getTime() < Date.now() - 1,
  );

  const foreign = restoredTransactions.find((t) => t.currency === "USD");
  check("a foreign-currency entry kept its rate", foreign?.fxRate, 0.709);
  check("and its converted base amount", foreign?.baseAmount, 14_180);

  const transfer = restoredTransactions.find((t) => t.type === "transfer");
  ok("a transfer still points at both of its accounts", !!transfer?.toAccountId);
  ok("and they are two different accounts", transfer?.accountId !== transfer?.toAccountId);

  const attachment = await db.attachment.findFirstOrThrow({ where: { workspaceId: targetId } });
  storageKeys.push(attachment.storageKey);
  const { readStoredFile } = await import("../src/lib/storage");
  const bytes = await readStoredFile(attachment.storageKey);
  check(
    "the receipt's contents are byte-for-byte identical",
    bytes ? Buffer.from(bytes).toString("utf8") : null,
    RECEIPT_BYTES.toString("utf8"),
  );

  const repayment = restoredTransactions.find((t) => t.payee === "Ahmad");
  check("a repayment still points at its debt", repayment?.debtId, debts[0]?.id);

  // The history isn't just carried, it still works: undo, in the restored
  // workspace, a deletion that was made in the original.
  const restoredSet = await db.changeSet.findFirstOrThrow({ where: { workspaceId: targetId } });
  const undone = await undoTo(targetId, null, restoredSet.id);
  ok("a deletion from before the backup can still be undone after it", undone.ok);
  const revived = await db.plan.findFirst({
    where: { workspaceId: targetId, title: "Rent (new amount)" },
    include: { parentPlan: true, occurrences: true, account: true },
  });
  check("the plan came back", revived?.title, "Rent (new amount)");
  check("attached to the right parent", revived?.parentPlan?.title, "Rent");
  check("and the restored account, not the original's", revived?.account.workspaceId, targetId);
  check("with its schedule", revived?.occurrences.length, 1);

  // A damaged file must leave what was there alone.
  const before = await db.transaction.count({ where: { workspaceId: targetId } });
  const damaged = JSON.parse(JSON.stringify(backup)) as typeof backup;
  damaged.transactions[damaged.transactions.length - 1].accountId = "missing-account";
  const failedCleanly = await restoreBackup(targetId, damaged).then(() => false, () => true);
  ok("a damaged file is refused", failedCleanly);
  check("and nothing was lost to it", await db.transaction.count({ where: { workspaceId: targetId } }), before);

  // Nothing the restore shouldn't touch.
  const members = await db.membership.count({ where: { workspaceId: targetId } });
  check("the workspace's members were left alone", members, 1);
}

/** The file the app saves by itself every day has to be as good as a download. */
async function dailyFile(workspaceId: string) {
  console.log("\nDaily backup");
  const parent = mkdtempSync(path.join(tmpdir(), "masareef-daily-"));
  const folder = path.join(parent, "Masareef Backups");
  try {
    check("makes its folder and saves", await backUpTo(workspaceId, folder), null);
    writeFileSync(path.join(folder, "mine.txt"), "keep me");
    const old = "Expenses Backup (daily) - 2020-01-01 Wednesday 10-00.json";
    writeFileSync(path.join(folder, old), "{}");
    for (let day = 1; day <= 29; day += 1) {
      writeFileSync(path.join(folder, `Expenses Backup (daily) - 2021-01-${String(day).padStart(2, "0")} Friday 10-00.json`), "{}");
    }
    check("again the same day", await backUpTo(workspaceId, folder), null);
    const files = readdirSync(folder);
    const ours = files.filter((name) => dayOfBackup(name));
    check("30 days kept, one file a day", ours.length, 30);
    ok("the oldest went", !files.includes(old));
    ok("a file of yours stays", files.includes("mine.txt"));
    ok("nothing half-written is left", !files.some((name) => name.endsWith(".part")));
    const saved: unknown = JSON.parse(readFileSync(path.join(folder, ours.sort().at(-1)!), "utf8"));
    ok("the file opens as a backup", validateBackup(saved));
    check(
      "with every entry in it",
      JSON.stringify((saved as { counts: unknown }).counts),
      JSON.stringify((await buildBackup(workspaceId)).counts),
    );
    check("a drive that isn't there is reported", await backUpTo(workspaceId, path.join(parent, "gone", "deeper")), "missing");
    check("and the last good one is remembered", getBackupStatus(workspaceId).at !== null, true);
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
}

async function main() {
  // One fixture serves both checks: coverage needs a row in every table to
  // inspect the exported columns, which is exactly what this builds.
  const { sourceId, targetId } = await buildFixture();
  const backup = await buildBackup(sourceId);

  checkCoverage(backup);
  await roundTrip(sourceId, targetId, backup);
  await dailyFile(sourceId);

  console.log(
    failed === 0
      ? `\n${passed} checks passed. The backup carries everything.\n`
      : `\n${failed} check(s) FAILED out of ${passed + failed}.\n`,
  );
  if (failed > 0) process.exit(1);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    for (const key of storageKeys) {
      await deleteStoredFile(key).catch(() => {});
    }
    await db.$disconnect();
  });
