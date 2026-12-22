"use server";

import path from "node:path";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { backUpTo } from "@/lib/auto-backup";
import { db } from "@/lib/db";
import { requireOwner } from "@/lib/workspace";
import type { ActionResult } from "./transactions";

/**
 * Choose where the daily backup goes, or null to stop it. A folder is only
 * accepted once a backup has really been saved there. Owner-only: it writes a
 * full copy of everything to the computer the app runs on.
 */
export async function setBackupFolder(raw: unknown): Promise<ActionResult> {
  const parsed = z.string().trim().min(1).max(400).nullable().safeParse(raw);
  if (!parsed.success || process.env.VERCEL) return { ok: false, error: "missing" };
  const { workspace } = await requireOwner();

  const folder = parsed.data && path.normalize(parsed.data);
  if (folder) {
    if (!path.isAbsolute(folder)) return { ok: false, error: "missing" };
    // Two sets of files under the same names would clear each other out.
    const taken = await db.workspace.count({ where: { backupFolder: folder, id: { not: workspace.id } } });
    if (taken) return { ok: false, error: "denied" };
    const problem = await backUpTo(workspace.id, folder);
    if (problem) return { ok: false, error: problem };
  }

  await db.workspace.update({ where: { id: workspace.id }, data: { backupFolder: folder } });
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}
