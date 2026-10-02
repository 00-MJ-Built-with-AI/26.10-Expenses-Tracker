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
 * silently loses your receipts isn't a backup.
 */

import { randomUUID } from "node:crypto";

import { db } from "./db";
import { readStoredFile, storeFile } from "./storage";

export const BACKUP_VERSION = 1;

/** Total receipt bytes to embed before giving up and listing the rest. */
const FILE_BUDGET_BYTES = 25 * 1024 * 1024;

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
  /** attachment id → base64 file contents, for those that fitted in the budget. */
  files: Record<string, string>;
  skippedFiles: string[];
};

type Row = Record<string, unknown>;

/** Drops columns that must not travel between workspaces. */
function clean(row: Row): Row {
  const { workspaceId, createdAt, updatedAt, ...rest } = row;
  void workspaceId;
  void createdAt;
  void updatedAt;
  return rest;
}

export async function buildBackup(workspaceId: string): Promise<BackupFile> {
  const workspace = await db.workspace.findUniqueOrThrow({ where: { id: workspaceId } });

  const [
    areas, categories, accounts, plans, transactions, occurrences,
    budgets, people, debtEntries, templates, attachments, exchangeRates,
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
    files,
    skippedFiles,
  };
}

export function validateBackup(value: unknown): value is BackupFile {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<BackupFile>;
  return (
    candidate.app === "masareef" &&
    candidate.formatVersion === BACKUP_VERSION &&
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
  attachments: number;
  filesRestored: number;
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
): Promise<RestoreSummary> {
  const ids = new Map<string, string>();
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

  // Clear first, in reverse dependency order. Memberships, invites and the
  // workspace row itself survive.
  await db.attachment.deleteMany({ where: { workspaceId } });
  await db.debtEntry.deleteMany({ where: { workspaceId } });
  await db.person.deleteMany({ where: { workspaceId } });
  await db.template.deleteMany({ where: { workspaceId } });
  await db.budget.deleteMany({ where: { workspaceId } });
  await db.occurrence.deleteMany({ where: { workspaceId } });
  await db.transaction.deleteMany({ where: { workspaceId } });
  await db.plan.deleteMany({ where: { workspaceId } });
  await db.account.deleteMany({ where: { workspaceId } });
  await db.category.deleteMany({ where: { workspaceId } });
  await db.area.deleteMany({ where: { workspaceId } });
  await db.exchangeRate.deleteMany({ where: { workspaceId } });

  await db.workspace.update({
    where: { id: workspaceId },
    data: {
      name: backup.workspace.name,
      currency: backup.workspace.currency,
      locale: backup.workspace.locale,
      monthStartDay: backup.workspace.monthStartDay,
      horizonMonths: backup.workspace.horizonMonths,
    },
  });

  await db.area.createMany({
    data: backup.areas.map((row) => ({ ...row, id: id(row), workspaceId }) as never),
  });

  // Two levels: parents before the children that point at them.
  const parents = backup.categories.filter((row) => !row.parentId);
  const children = backup.categories.filter((row) => row.parentId);
  await db.category.createMany({
    data: parents.map((row) => ({ ...row, id: id(row), parentId: null, workspaceId }) as never),
  });
  await db.category.createMany({
    data: children.map(
      (row) => ({ ...row, id: id(row), parentId: remap(row.parentId), workspaceId }) as never,
    ),
  });

  await db.account.createMany({
    data: backup.accounts.map((row) => ({ ...row, id: id(row), workspaceId }) as never),
  });

  // Plans can reference the plan they were split from, so link that afterwards.
  await db.plan.createMany({
    data: backup.plans.map(
      (row) =>
        ({
          ...row,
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
    await db.plan.update({
      where: { id: id(row) },
      data: { parentPlanId: remap(row.parentPlanId) },
    });
  }

  await db.transaction.createMany({
    data: backup.transactions.map(
      (row) =>
        ({
          ...row,
          id: id(row),
          workspaceId,
          accountId: remap(row.accountId),
          toAccountId: remap(row.toAccountId),
          areaId: remap(row.areaId),
          categoryId: remap(row.categoryId),
          planId: remap(row.planId),
          // The person who originally recorded it may not exist here.
          createdById: null,
        }) as never,
    ),
  });

  await db.occurrence.createMany({
    data: backup.occurrences.map(
      (row) =>
        ({
          ...row,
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

  await db.budget.createMany({
    data: backup.budgets.map(
      (row) =>
        ({
          ...row,
          id: id(row),
          workspaceId,
          categoryId: remap(row.categoryId),
          areaId: remap(row.areaId),
        }) as never,
    ),
  });

  await db.person.createMany({
    data: backup.people.map((row) => ({ ...row, id: id(row), workspaceId }) as never),
  });

  await db.debtEntry.createMany({
    data: backup.debtEntries.map(
      (row) =>
        ({
          ...row,
          id: id(row),
          workspaceId,
          personId: remap(row.personId),
          transactionId: remap(row.transactionId),
        }) as never,
    ),
  });

  await db.template.createMany({
    data: backup.templates.map(
      (row) =>
        ({
          ...row,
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
  for (const row of backup.attachments) {
    const encoded = backup.files[row.id as string];
    if (!encoded) continue;

    const bytes = Buffer.from(encoded, "base64");
    const storageKey = await storeFile(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
      String(row.mimeType),
    );

    await db.attachment.create({
      data: {
        id: id(row),
        workspaceId,
        transactionId: remap(row.transactionId)!,
        fileName: String(row.fileName),
        mimeType: String(row.mimeType),
        size: Number(row.size),
        storageKey,
      },
    });
    filesRestored += 1;
  }

  await db.exchangeRate.createMany({
    data: backup.exchangeRates.map((row) => ({ ...row, id: id(row), workspaceId }) as never),
  });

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
    attachments: filesRestored,
    filesRestored,
  };
}
