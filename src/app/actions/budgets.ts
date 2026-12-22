"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { requireWrite } from "@/lib/workspace";
import { tracked } from "@/lib/tracked";
import { BUDGET_SCOPES } from "@/lib/enums";
import { MAX_MINOR } from "@/lib/money";
import type { ActionResult } from "./transactions";

const budgetSchema = z
  .object({
    scope: z.enum(BUDGET_SCOPES),
    categoryId: z.string().min(1).nullable().optional(),
    areaId: z.string().min(1).nullable().optional(),
    amount: z.number().int().positive().max(MAX_MINOR),
    period: z.enum(["monthly", "yearly"]).default("monthly"),
  })
  .refine((value) => value.scope !== "category" || !!value.categoryId, {
    message: "Pick a category.",
  })
  .refine((value) => value.scope !== "area" || !!value.areaId, {
    message: "Pick an area.",
  });

export async function saveBudget(id: string | null, raw: unknown): Promise<ActionResult> {
  return tracked<ActionResult>(id ? "update" : "create", "Budget", async () => {
    const parsed = budgetSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
    }

    const { workspace } = await requireWrite();
    const input = parsed.data;

    const data = {
      scope: input.scope,
      // Clear the dimension that doesn't apply, so a budget switched from
      // category to area doesn't keep a stale category link.
      categoryId: input.scope === "category" ? (input.categoryId ?? null) : null,
      areaId: input.scope === "area" ? (input.areaId ?? null) : null,
      amount: input.amount,
      period: input.period,
      currency: workspace.currency,
    };

    if (id) {
      const existing = await db.budget.findFirst({ where: { id, workspaceId: workspace.id } });
      if (!existing) return { ok: false, error: "Not found." };
      await db.budget.update({ where: { id }, data });
    } else {
      await db.budget.create({ data: { ...data, workspaceId: workspace.id } });
    }

    revalidatePath("/", "layout");
    return { ok: true, data: undefined };
  });
}

export async function removeBudget(id: string): Promise<ActionResult> {
  return tracked<ActionResult>("delete", "Budget", async () => {
    const { workspace } = await requireWrite();
    const budget = await db.budget.findFirst({ where: { id, workspaceId: workspace.id } });
    if (!budget) return { ok: false, error: "Not found." };

    await db.budget.delete({ where: { id } });

    revalidatePath("/", "layout");
    return { ok: true, data: undefined };
  });
}

const limitsSchema = z
  .array(z.object({ categoryId: z.string().min(1), amount: z.number().int().min(0).max(MAX_MINOR) }))
  .min(1)
  .max(500);

/** Monthly limits for several categories in one go. Zero takes one off. */
export async function saveCategoryLimits(raw: unknown): Promise<ActionResult> {
  return tracked<ActionResult>("update", "Budget", async () => {
    const parsed = limitsSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Invalid input" };

    const { workspace } = await requireWrite();
    const ids = parsed.data.map((limit) => limit.categoryId);
    const [known, existing] = await Promise.all([
      db.category.count({ where: { workspaceId: workspace.id, id: { in: ids } } }),
      db.budget.findMany({ where: { workspaceId: workspace.id, scope: "category", archived: false, categoryId: { in: ids } } }),
    ]);
    if (known !== new Set(ids).size) return { ok: false, error: "Category not found." };

    await db.$transaction(async (tx) => {
      for (const { categoryId, amount } of parsed.data) {
        const mine = { id: { in: existing.filter((b) => b.categoryId === categoryId).map((b) => b.id) } };
        if (amount === 0) await tx.budget.deleteMany({ where: mine });
        else if (mine.id.in.length > 0) await tx.budget.updateMany({ where: mine, data: { amount } });
        else {
          await tx.budget.create({
            data: { workspaceId: workspace.id, scope: "category", categoryId, amount, period: "monthly", currency: workspace.currency },
          });
        }
      }
    });

    revalidatePath("/", "layout");
    return { ok: true, data: undefined };
  });
}
