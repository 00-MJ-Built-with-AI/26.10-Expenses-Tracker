/**
 * A backup every day, into a folder of yours.
 *
 * Point it at a folder that Google Drive or OneDrive keeps in sync and the copy
 * survives this computer. Each day keeps one file, replaced during the day as
 * things change; the newest 30 days are kept. Files are recognised by their
 * exact name, so nothing else in the folder is ever touched.
 */

import path from "node:path";
import { access, mkdir, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";

import { buildBackup } from "./backup";
import { backupFileName, DAILY_LABEL, dayOfBackup, filesToDrop } from "./backup-name";
import { fromDate } from "./dates";
import { db } from "./db";

/** How often to look, and how old today's copy gets before a change replaces it. */
const LOOK_EVERY = 5 * 60_000;
/** Sooner after a failure: Google Drive takes a moment to appear after signing in. */
const TRY_AGAIN = 30_000;
const REPLACE_AFTER = 60 * 60_000;

export type BackupStatus = { at: number | null; error: string | null };

/** Shared with the pages, which run in the same process but another bundle. */
const shared = globalThis as unknown as {
  masareefBackups?: Map<string, BackupStatus>;
  masareefBackupTimer?: NodeJS.Timeout;
};
const statuses = (shared.masareefBackups ??= new Map());

export function getBackupStatus(workspaceId: string): BackupStatus {
  return statuses.get(workspaceId) ?? { at: null, error: null };
}

function explain(error: unknown): string {
  const code = (error as NodeJS.ErrnoException)?.code;
  if (code === "ENOENT") return "missing";
  if (code === "EACCES" || code === "EPERM" || code === "EROFS") return "denied";
  if (code === "ENOSPC") return "full";
  return "failed";
}

/** Made if it isn't there, but only inside a folder that is: G:\ may not be up yet. */
async function openFolder(folder: string): Promise<string[]> {
  await mkdir(folder).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
  return readdir(folder);
}

async function save(workspaceId: string, folder: string): Promise<void> {
  await openFolder(folder);
  const text = JSON.stringify(await buildBackup(workspaceId));
  const target = path.join(folder, backupFileName(new Date(), DAILY_LABEL));

  // Written under another name first: a file with the real name is a whole one.
  await writeFile(`${target}.part`, text, "utf8");
  await rename(`${target}.part`, target);
  if ((await stat(target)).size !== Buffer.byteLength(text)) throw new Error("backup came out the wrong size");

  // Only once the new one is safely there.
  for (const name of filesToDrop(await readdir(folder))) await unlink(path.join(folder, name));
}

/** Save now. Returns what went wrong, if anything did. */
export async function backUpTo(workspaceId: string, folder: string): Promise<string | null> {
  try {
    await save(workspaceId, folder);
    statuses.set(workspaceId, { at: Date.now(), error: null });
    return null;
  } catch (error) {
    console.error("daily backup failed", error);
    const reason = explain(error);
    statuses.set(workspaceId, { at: getBackupStatus(workspaceId).at, error: reason });
    return reason;
  }
}

async function look() {
  const workspaces = await db.workspace.findMany({
    where: { backupFolder: { not: null } },
    select: { id: true, backupFolder: true, updatedAt: true },
  });
  for (const { id, backupFolder, updatedAt } of workspaces) {
    const folder = backupFolder!;
    try {
      const newest = (await openFolder(folder)).filter((name) => dayOfBackup(name)).sort().at(-1);
      if (newest && dayOfBackup(newest) === fromDate(new Date())) {
        const at = (await stat(path.join(folder, newest))).mtimeMs;
        const change = await db.changeSet.findFirst({
          where: { workspaceId: id },
          orderBy: { createdAt: "desc" },
          select: { createdAt: true },
        });
        const changed = Math.max(change?.createdAt.getTime() ?? 0, updatedAt.getTime());
        if (changed <= at || Date.now() - at < REPLACE_AFTER) {
          statuses.set(id, { at, error: null });
          continue;
        }
      }
      await backUpTo(id, folder);
    } catch (error) {
      statuses.set(id, { at: getBackupStatus(id).at, error: explain(error) });
    }
  }
}

/** Runs for as long as the app does, starting with a look right away. */
export function startDailyBackup() {
  if (shared.masareefBackupTimer) return;
  const run = async () => {
    await look().catch((error) => console.error("daily backup", error));
    const failed = [...statuses.values()].some((status) => status.error);
    shared.masareefBackupTimer = setTimeout(run, failed ? TRY_AGAIN : LOOK_EVERY);
  };
  shared.masareefBackupTimer = setTimeout(run, 0);
}

/** Folders on this computer that are copied to the cloud, ready to pick. */
export async function cloudFolders(): Promise<string[]> {
  const drives = [..."DEFGHIJKLMNOPQRSTUVWXYZ"].map((letter) => `${letter}:\\My Drive`);
  const candidates = [...drives, process.env.OneDrive, process.env.USERPROFILE && path.join(process.env.USERPROFILE, "Dropbox")];
  const found = await Promise.all(
    candidates.map(async (folder) => {
      if (!folder) return null;
      return access(folder).then(() => path.join(folder, "Masareef Backups"), () => null);
    }),
  );
  return found.filter((folder): folder is string => folder !== null);
}
