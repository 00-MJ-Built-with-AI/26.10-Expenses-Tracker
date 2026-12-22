/**
 * Whole-workspace backup and restore, for the download/upload buttons in
 * Settings.
 *
 * Two things make this different from the `db:export` CLI script:
 *
 *  1. It is scoped to ONE workspace and contains no users, no password hashes
 *     and no invitations — a backup file you email to yourself shouldn't carry
 *     credentials.
 *  2. Every id is REMAPPED on restore. Preserving ids would be simpler, but it
 *     would break the moment you restored the same file into a second workspace
 *     in the same database. Remapping makes the file safe to import anywhere.
 *
 * Receipt files are embedded as base64 up to a size cap, because a backup that
 * silently loses your receipts isn't a backup. Anything that doesn't fit is
 * named in `skippedFiles`, and the restore reports what it couldn't put back —
 * the one thing worse than an incomplete backup is one that looks complete.
 */

import { randomUUID } from "node:crypto";

import { db } from "./db";
import { readStoredFile, storeFile } from "./storage";

/**
 * 2 added createdAt/updatedAt to every row; 3 added the change history. Older
 * files still restore — see `validateBackup` — just without what they lack.
 */
export const BACKUP_VERSION = 3;

/** Oldest format this build can still read. */
const MIN_SUPPORTED_VERSION = 1;

/**
 * Total receipt bytes to embed before giving up and listing the rest. 200MB of
 * base64 is a large file but still one a browser will download; the previous
 * 25MB quietly truncated a few years of receipts.
 */
const FILE_BUDGET_BYTES = 200 * 1024 * 1024;

export type BackupFile = {
  app: "masareef";
  formatVersion: number;
  exportedAt: string;
  workspace: {
    name: string;
    currency: string;
    locale: string;
    monthStartDay: number;
    horizonMonths: number;
    /** Absent from older files. */
    defaultAreaId?: string | null;
    everydaySpending?: number;
  };
  areas: Row[];
  categories: Row[];
  accounts: Row[];
  plans: Row[];
  transactions: Row[];
  occurrences: Row[];
  budgets: Row[];
  people: Row[];
  debtEntries: Row[];
  templates: Row[];
  attachments: Row[];
  exchangeRates: Row[];
  /** Everything the History screen can undo. Absent before version 3. */
  changeSets?: Row[];
  changeItems?: Row[];
  /** attachment id → base64 file contents, for those that fitted in the budget. */
  files: Record<string, string>;
  skippedFiles: string[];
  /** Row counts as built, so a restore can prove it wrote everything. */
  counts: Record<string, number>;
};

type Row = Record<string, unknown>;

/**
 * Drops the one column that must not travel between workspaces.
 *
 * `createdAt` and `updatedAt` are kept deliberately: they are part of the
 * record. Dropping them made every restored row look as though it had been
 * entered on the day of the restore, which quietly rewrote the order of
 * "recent" and lost when anything actually happened.
 */
function clean(row: Row): Row {
  const { workspaceId, ...rest } = row;
  void workspaceId;
  return rest;
}

export async function buildBackup(workspaceId: string): Promise<BackupFile> {
  const workspace = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId } });

  const [
    areas, categories, accounts, plans, transactions, occurrences,
    budgets, people, debtEntries, templates, attachments, exchangeRates, changeSets, changeItems,
  ] = await Promise.all([
    db.area.findMany({ where: { workspaceId } }),
    db.category.findMany({ where: { workspaceId } }),
    db.account.findMany({ where: { workspaceId } }),
    db.plan.findMany({ where: { workspaceId } }),
    db.transaction.findMany({ where: { workspaceId } }),
    db.occurrence.findMany({ where: { workspaceId } }),
    db.budget.findMany({ where: { workspaceId } }),
    db.person.findMany({ where: { workspaceId } }),
    db.debtEntry.findMany({ where: { workspaceId } }),
    db.template.findMany({ where: { workspaceId } }),
    db.attachment.findMany({ where: { workspaceId } }),
    db.exchangeRate.findMany({ where: { workspaceId } }),
    db.changeSet.findMany({ where: { workspaceId } }),
    db.changeItem.findMany({ where: { changeSet: { workspaceId } } }),
  ]);

  const files: Record<string, string> = {};
  const skippedFiles: string[] = [];
  let used = 0;

  for (const attachment of attachments) {
    if (used + attachment.size > FILE_BUDGET_BYTES) {
      skippedFiles.push(attachment.fileName);
      continue;
    }
    const bytes = await readStoredFile(attachment.storageKey);
    if (!bytes) {
      skippedFiles.push(attachment.fileName);
      continue;
    }
    files[attachment.id] = Buffer.from(bytes).toString("base64");
    used += attachment.size;
  }

  return {
    app: "masareef",
    formatVersion: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    workspace: {
      name: workspace.name,
      currency: workspace.currency,
      locale: workspace.locale,
      monthStartDay: workspace.monthStartDay,
      horizonMonths: workspace.horizonMonths,
      defaultAreaId: workspace.defaultAreaId,
      everydaySpending: workspace.everydaySpending,
    },
    areas: areas.map(clean),
    categories: categories.map(clean),
    accounts: accounts.map(clean),
    plans: plans.map(clean),
    transactions: transactions.map(clean),
    occurrences: occurrences.map(clean),
    budgets: budgets.map(clean),
    people: people.map(clean),
    debtEntries: debtEntries.map(clean),
    templates: templates.map(clean),
    attachments: attachments.map(clean),
    exchangeRates: exchangeRates.map(clean),
    changeSets: changeSets.map(clean),
    changeItems,
    files,
    skippedFiles,
    counts: {
      areas: areas.length,
      categories: categories.length,
      accounts: accounts.length,
      plans: plans.length,
      transactions: transactions.length,
      occurrences: occurrences.length,
      budgets: budgets.length,
      people: people.length,
      debtEntries: debtEntries.length,
      templates: templates.length,
      attachments: attachments.length,
      exchangeRates: exchangeRates.length,
      changeSets: changeSets.length,
      changeItems: changeItems.length,
    },
  };
}

/**
 * Accepts any format from MIN_SUPPORTED_VERSION up to this build's.
 *
 * The previous check demanded an exact match, which meant the day the format
 * changed every backup the user already held became unrestorable. A backup you
 * can't read is not a backup.
 */
export function validateBackup(value: unknown): value is BackupFile {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<BackupFile>;
  const version = candidate.formatVersion;
  return (
    candidate.app === "masareef" &&
    typeof version === "number" &&
    version >= MIN_SUPPORTED_VERSION &&
    version <= BACKUP_VERSION &&
    Array.isArray(candidate.transactions) &&
    Array.isArray(candidate.accounts)
  );
}

export type RestoreSummary = {
  areas: number;
  categories: number;
  accounts: number;
  plans: number;
  transactions: number;
  occurrences: number;
  budgets: number;
  people: number;
  debts: number;
  templates: number;
  exchangeRates: number;
  attachments: number;
  filesRestored: number;
  /**
   * Receipts the file listed but carried no bytes for — skipped at export time,
   * or hand-edited out. Their rows are not restored, since an attachment with
   * no file behind it is a broken link, and the caller is told how many.
   */
  attachmentsWithoutFiles: number;
};

/**
 * Replaces everything in the workspace with the contents of the file.
 *
 * Destructive by design — a restore that merged would leave you with duplicates
 * and no way to tell which copy was real. Members and invitations are left
 * alone, so restoring doesn't lock your family out.
 */
export async function restoreBackup(
  workspaceId: string,
  backup: BackupFile,
  /** Filled with old id → new id, for a caller that wants to check the result. */
  ids: Map<string, string> = new Map(),
): Promise<RestoreSummary> {
  // One transaction for the whole thing. It starts by deleting everything, so a
  // file that turned out to be damaged halfway through would otherwise leave
  // neither the old data nor the new.
  return db.$transaction((tx) => write(tx, workspaceId, backup, ids), {
    maxWait: 10_000,
    timeout: 300_000,
  });
}

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

async function write(
  tx: Tx,
  workspaceId: string,
  backup: BackupFile,
  ids: Map<string, string>,
): Promise<RestoreSummary> {
  const remap = (oldId: unknown): string | null => {
    if (typeof oldId !== "string") return null;
    let next = ids.get(oldId);
    if (!next) {
      next = randomUUID();
      ids.set(oldId, next);
    }
    return next;
  };
  const id = (row: Row) => remap(row.id)!;

  /**
   * JSON has no Date, so timestamps arrive as ISO strings. Version 1 files
   * carry none at all — those rows fall back to the database default, which is
   * the only honest answer when the original time wasn't recorded.
   */
  const stamps = (row: Row): Row => {
    const out: Row = {};
    if (typeof row.createdAt === "string") out.createdAt = new Date(row.createdAt);
    if (typeof row.updatedAt === "string") out.updatedAt = new Date(row.updatedAt);
    return out;
  };

  // Clear first, in reverse dependency order. Memberships, invites and the
  // workspace row itself survive.
  await tx.changeSet.deleteMany({ where: { workspaceId } });
  await tx.attachment.deleteMany({ where: { workspaceId } });
  await tx.debtEntry.deleteMany({ where: { workspaceId } });
  await tx.person.deleteMany({ where: { workspaceId } });
  await tx.template.deleteMany({ where: { workspaceId } });
  await tx.budget.deleteMany({ where: { workspaceId } });
  await tx.occurrence.deleteMany({ where: { workspaceId } });
  await tx.transaction.deleteMany({ where: { workspaceId } });
  await tx.plan.deleteMany({ where: { workspaceId } });
  await tx.account.deleteMany({ where: { workspaceId } });
  await tx.category.deleteMany({ where: { workspaceId } });
  await tx.area.deleteMany({ where: { workspaceId } });
  await tx.exchangeRate.deleteMany({ where: { workspaceId } });

  await tx.workspace.update({
    where: { id: workspaceId },
    data: {
      name: backup.workspace.name,
      currency: backup.workspace.currency,
      locale: backup.workspace.locale,
      monthStartDay: backup.workspace.monthStartDay,
      horizonMonths: backup.workspace.horizonMonths,
      defaultAreaId: remap(backup.workspace.defaultAreaId),
      everydaySpending: backup.workspace.everydaySpending ?? 0,
    },
  });

  await tx.area.createMany({
    data: backup.areas.map((row) => ({ ...row, ...stamps(row), id: id(row), workspaceId }) as never),
  });

  // Two levels: parents before the children that point at them.
  const parents = backup.categories.filter((row) => !row.parentId);
  const children = backup.categories.filter((row) => row.parentId);
  await tx.category.createMany({
    data: parents.map(
      (row) => ({ ...row, ...stamps(row), id: id(row), parentId: null, workspaceId }) as never,
    ),
  });
  await tx.category.createMany({
    data: children.map(
      (row) =>
        ({ ...row, ...stamps(row), id: id(row), parentId: remap(row.parentId), workspaceId }) as never,
    ),
  });

  await tx.account.createMany({
    data: backup.accounts.map(
      (row) =>
        ({
          ...row,
          ...stamps(row),
          id: id(row),
          workspaceId,
          payFromAccountId: remap(row.payFromAccountId),
          // Files from before cards had a paying account also marked every card
          // as counted, which now means "take its debt off my total".
          ...(row.type === "card" && !("payFromAccountId" in row) ? { includeInTotals: false } : {}),
        }) as never,
    ),
  });

  // Plans can reference the plan they were split from, so link that afterwards.
  await tx.plan.createMany({
    data: backup.plans.map(
      (row) =>
        ({
          ...row,
          ...stamps(row),
          id: id(row),
          workspaceId,
          accountId: remap(row.accountId),
          areaId: remap(row.areaId),
          categoryId: remap(row.categoryId),
          seriesId: remap(row.seriesId) ?? randomUUID(),
          parentPlanId: null,
        }) as never,
    ),
  });
  for (const row of backup.plans) {
    if (!row.parentPlanId) continue;
    await tx.plan.update({
      where: { id: id(row) },
      data: {
        parentPlanId: remap(row.parentPlanId),
        // Re-assert the timestamp: @updatedAt would otherwise stamp this
        // second-pass link with the time of the restore, so a split plan came
        // back looking as though it had just been edited.
        ...stamps(row),
      },
    });
  }

  await tx.transaction.createMany({
    data: backup.transactions.map(
      (row) =>
        ({
          ...row,
          ...stamps(row),
          id: id(row),
          workspaceId,
          accountId: remap(row.accountId),
          toAccountId: remap(row.toAccountId),
          areaId: remap(row.areaId),
          categoryId: remap(row.categoryId),
          planId: remap(row.planId),
          debtId: remap(row.debtId),
          // The person who originally recorded it may not exist here.
          createdById: null,
        }) as never,
    ),
  });

  await tx.occurrence.createMany({
    data: backup.occurrences.map(
      (row) =>
        ({
          ...row,
          ...stamps(row),
          id: id(row),
          workspaceId,
          planId: remap(row.planId),
          transactionId: remap(row.transactionId),
          overrideAccountId: remap(row.overrideAccountId),
          overrideAreaId: remap(row.overrideAreaId),
          overrideCategoryId: remap(row.overrideCategoryId),
          paidAt: row.paidAt ? new Date(row.paidAt as string) : null,
        }) as never,
    ),
  });

  await tx.budget.createMany({
    data: backup.budgets.map(
      (row) =>
        ({
          ...row,
          ...stamps(row),
          id: id(row),
          workspaceId,
          categoryId: remap(row.categoryId),
          areaId: remap(row.areaId),
        }) as never,
    ),
  });

  await tx.person.createMany({
    data: backup.people.map(
      (row) => ({ ...row, ...stamps(row), id: id(row), workspaceId }) as never,
    ),
  });

  await tx.debtEntry.createMany({
    data: backup.debtEntries.map(
      (row) =>
        ({
          ...row,
          ...stamps(row),
          id: id(row),
          workspaceId,
          personId: remap(row.personId),
          transactionId: remap(row.transactionId),
          accountId: remap(row.accountId),
          areaId: remap(row.areaId),
        }) as never,
    ),
  });

  await tx.template.createMany({
    data: backup.templates.map(
      (row) =>
        ({
          ...row,
          ...stamps(row),
          id: id(row),
          workspaceId,
          accountId: remap(row.accountId),
          areaId: remap(row.areaId),
          categoryId: remap(row.categoryId),
        }) as never,
    ),
  });

  // Receipts are written back through the storage driver, which hands out a
  // fresh key — so a restore works the same whether files live on disk or in a
  // bucket. Attachments whose bytes aren't in the file are dropped rather than
  // restored as broken thumbnails.
  let filesRestored = 0;
  let attachmentsWithoutFiles = 0;
  const storageKeys = new Map<string, string>();
  for (const row of backup.attachments) {
    const encoded = backup.files[row.id as string];
    if (!encoded) {
      attachmentsWithoutFiles += 1;
      continue;
    }

    const bytes = Buffer.from(encoded, "base64");
    const storageKey = await storeFile(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
      String(row.mimeType),
    );

    await tx.attachment.create({
      data: {
        id: id(row),
        workspaceId,
        transactionId: remap(row.transactionId)!,
        fileName: String(row.fileName),
        mimeType: String(row.mimeType),
        size: Number(row.size),
        storageKey,
        ...stamps(row),
      },
    });
    storageKeys.set(String(row.storageKey), storageKey);
    filesRestored += 1;
  }

  await tx.exchangeRate.createMany({
    data: backup.exchangeRates.map(
      (row) => ({ ...row, ...stamps(row), id: id(row), workspaceId }) as never,
    ),
  });

  // The history describes rows by id, inside JSON, so those ids are translated
  // too — otherwise every "undo" in it would point at entries that don't exist.
  const sets = backup.changeSets ?? [];
  const known = new Set(
    (await tx.user.findMany({
      where: { id: { in: sets.map((row) => row.userId).filter((v): v is string => typeof v === "string") } },
      select: { id: true },
    })).map((user) => user.id),
  );
  const translate = (json: unknown): string | null => {
    if (typeof json !== "string") return null;
    const row = JSON.parse(json) as Row;
    for (const key of Object.keys(row)) {
      if (key === "workspaceId") row[key] = workspaceId;
      else if (key === "createdById") row[key] = null;
      else if (key === "storageKey") row[key] = storageKeys.get(String(row[key])) ?? row[key];
      else if (key === "id" || key.endsWith("Id")) row[key] = remap(row[key]);
    }
    return JSON.stringify(row);
  };
  await tx.changeSet.createMany({
    data: sets.map(
      (row) =>
        ({
          ...row,
          ...stamps(row),
          id: id(row),
          workspaceId,
          entityId: remap(row.entityId),
          userId: known.has(String(row.userId)) ? row.userId : null,
        }) as never,
    ),
  });
  await tx.changeItem.createMany({
    data: (backup.changeItems ?? []).map(
      (row) =>
        ({
          ...row,
          id: id(row),
          changeSetId: remap(row.changeSetId),
          rowId: remap(row.rowId),
          before: translate(row.before),
          after: translate(row.after),
        }) as never,
    ),
  });

  // Count what actually landed before committing. If a single row is short, the
  // whole restore is thrown away and the old data stays exactly as it was.
  const where = { where: { workspaceId } };
  const landed: Array<[string, number, number]> = [
    ["areas", backup.areas.length, await tx.area.count(where)],
    ["categories", backup.categories.length, await tx.category.count(where)],
    ["accounts", backup.accounts.length, await tx.account.count(where)],
    ["plans", backup.plans.length, await tx.plan.count(where)],
    ["transactions", backup.transactions.length, await tx.transaction.count(where)],
    ["occurrences", backup.occurrences.length, await tx.occurrence.count(where)],
    ["budgets", backup.budgets.length, await tx.budget.count(where)],
    ["people", backup.people.length, await tx.person.count(where)],
    ["debts", backup.debtEntries.length, await tx.debtEntry.count(where)],
    ["templates", backup.templates.length, await tx.template.count(where)],
    ["exchange rates", backup.exchangeRates.length, await tx.exchangeRate.count(where)],
    ["history", sets.length, await tx.changeSet.count(where)],
  ];
  const short = landed.filter(([, expected, actual]) => expected !== actual);
  if (short.length > 0) {
    throw new Error(`Restore incomplete: ${short.map(([name, e, a]) => `${name} ${a}/${e}`).join(", ")}`);
  }

  return {
    areas: backup.areas.length,
    categories: backup.categories.length,
    accounts: backup.accounts.length,
    plans: backup.plans.length,
    transactions: backup.transactions.length,
    occurrences: backup.occurrences.length,
    budgets: backup.budgets.length,
    people: backup.people.length,
    debts: backup.debtEntries.length,
    templates: backup.templates.length,
    exchangeRates: backup.exchangeRates.length,
    attachments: filesRestored,
    filesRestored,
    attachmentsWithoutFiles,
  };
}
