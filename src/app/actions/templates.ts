"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { requireWrite } from "@/lib/workspace";
import { tracked } from "@/lib/tracked";
import { MAX_MINOR } from "@/lib/money";
import type { ActionResult } from "./transactions";

const templateSchema = z.object({
  title: z.string().trim().min(1).max(60),
  titleAr: z.string().trim().max(60).nullable().optional(),
  txType: z.enum(["expense", "income"]).default("expense"),
  amount: z.number().int().positive().max(MAX_MINOR).nullable().optional(),
  accountId: z.string().min(1).nullable().optional(),
  areaId: z.string().min(1).nullable().optional(),
  categoryId: z.string().min(1).nullable().optional(),
  note: z.string().trim().max(200).nullable().optional(),
  icon: z.string().trim().min(1).max(40).default("zap"),
});

export async function saveTemplate(id: string | null, raw: unknown): Promise<ActionResult> {
  return tracked<ActionResult>(id ? "update" : "create", "Template", async () => {
    const parsed = templateSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }

    const { workspace } = await requireWrite();
    const input = parsed.data;
    const data = {
      title: input.title,
      titleAr: input.titleAr || null,
      txType: input.txType,
      amount: input.amount ?? null,
      accountId: input.accountId || null,
      areaId: input.areaId || null,
      categoryId: input.categoryId || null,
      note: input.note || null,
      icon: input.icon,
      currency: workspace.currency,
    };

    if (id) {
      const existing = await db.template.findFirst({ where: { id, workspaceId: workspace.id } });
      if (!existing) return { ok: false, error: "Not found." };
      await db.template.update({ where: { id }, data });
    } else {
      const count = await db.template.count({ where: { workspaceId: workspace.id } });
      await db.template.create({ data: { ...data, workspaceId: workspace.id, sortOrder: count } });
    }

    revalidatePath("/", "layout");
    return { ok: true, data: undefined };
  });
}

export async function removeTemplate(id: string): Promise<ActionResult> {
  return tracked<ActionResult>("delete", "Template", async () => {
    const { workspace } = await requireWrite();
    const template = await db.template.findFirst({ where: { id, workspaceId: workspace.id } });
    if (!template) return { ok: false, error: "Not found." };

    await db.template.delete({ where: { id } });
    revalidatePath("/", "layout");
    return { ok: true, data: undefined };
  });
}

/**
 * Bump the counter so the quick-add sheet can order templates by how often they
 * actually get used, rather than by when they were created.
 */
export async function noteTemplateUsed(id: string): Promise<void> {
  const { workspace } = await requireWrite();
  await db.template.updateMany({
    where: { id, workspaceId: workspace.id },
    data: { useCount: { increment: 1 } },
  });
}
