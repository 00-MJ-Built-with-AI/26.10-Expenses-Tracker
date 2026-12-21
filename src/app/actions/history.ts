"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getHistory, TRACKED, undoPlan, undoTo, type HistoryEntry } from "@/lib/history";
import { getContext, requireWrite } from "@/lib/workspace";
import type { ActionResult } from "./transactions";

/** Every recorded change to one entry. A plan includes its own schedule. */
export async function entryHistory(entity: string, rowId: string): Promise<HistoryEntry[]> {
  const parsed = z.object({ entity: z.enum(TRACKED), rowId: z.string().min(1) }).safeParse({ entity, rowId });
  if (!parsed.success) return [];
  const { workspace } = await getContext();
  return getHistory(workspace.id, { entity: parsed.data.entity, rowIds: [rowId], take: 50 });
}

/** What undoing would take with it, so the question can be asked honestly. */
export async function previewUndo(changeSetId: string): Promise<HistoryEntry[]> {
  const { workspace } = await getContext();
  const sets = await undoPlan(workspace.id, changeSetId);
  if (!sets) return [];
  const wanted = new Set(sets.map((set) => set.id));
  const recent = await getHistory(workspace.id, { take: 500 });
  return recent.filter((entry) => wanted.has(entry.id));
}

export async function undoChange(changeSetId: string): Promise<ActionResult> {
  const { workspace, userId } = await requireWrite();
  const result = await undoTo(workspace.id, userId, changeSetId);
  if (!result.ok) return result;
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}
