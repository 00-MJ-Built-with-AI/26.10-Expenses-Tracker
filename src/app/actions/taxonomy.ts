"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { requireWrite } from "@/lib/workspace";
import { tracked } from "@/lib/tracked";
import { ACCOUNT_TYPES, CATEGORY_KINDS } from "@/lib/enums";
import { MAX_MINOR } from "@/lib/money";
import type { ActionResult } from "./transactions";

const name = z.string().trim().min(1).max(60);
const nameAr = z.string().trim().max(60).nullable().optional();
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const icon = z.string().trim().min(1).max(40);

function revalidateEverything() {
  revalidatePath("/", "layout");
}

// ─────────────────────────────────────────────────────────────
// Areas
// ─────────────────────────────────────────────────────────────

const areaSchema = z.object({ name, nameAr, color, icon });

export async function saveArea(id: string | null, raw: unknown): Promise<ActionResult> {
  return tracked<ActionResult>(id ? "update" : "create", "Area", async () => {
    const parsed = areaSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

    const { workspace } = await requireWrite();
    const data = { ...parsed.data, nameAr: parsed.data.nameAr || null };

    if (id) {
      const existing = await db.area.findFirst({ where: { id, workspaceId: workspace.id } });
      if (!existing) return { ok: false, error: "Not found." };
      await db.area.update({ where: { id }, data });
    } else {
      const count = await db.area.count({ where: { workspaceId: workspace.id } });
      await db.area.create({ data: { ...data, workspaceId: workspace.id, sortOrder: count } });
    }

    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

/**
 * Deleting something that's been used would erase the tag from real history, so
 * anything already referenced is ARCHIVED instead — it disappears from the
 * pickers but past transactions keep their label.
 */
export async function removeArea(id: string): Promise<ActionResult<{ archived: boolean }>> {
  return tracked<ActionResult<{ archived: boolean }>>("delete", "Area", async () => {
    const { workspace } = await requireWrite();
    const area = await db.area.findFirst({ where: { id, workspaceId: workspace.id } });
    if (!area) return { ok: false, error: "Not found." };

    const inUse =
      (await db.transaction.count({ where: { areaId: id } })) > 0 ||
      (await db.plan.count({ where: { areaId: id } })) > 0;

    if (inUse) {
      await db.area.update({ where: { id }, data: { archived: true } });
    } else {
      await db.area.delete({ where: { id } });
    }

    revalidateEverything();
    return { ok: true, data: { archived: inUse } };
  });
}

export async function restoreArea(id: string): Promise<ActionResult> {
  return tracked<ActionResult>("update", "Area", async () => {
    const { workspace } = await requireWrite();
    const area = await db.area.findFirst({ where: { id, workspaceId: workspace.id } });
    if (!area) return { ok: false, error: "Not found." };

    await db.area.update({ where: { id }, data: { archived: false } });
    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

// ─────────────────────────────────────────────────────────────
// Categories
// ─────────────────────────────────────────────────────────────

const categorySchema = z.object({
  name,
  nameAr,
  color,
  icon,
  kind: z.enum(CATEGORY_KINDS),
  parentId: z.string().min(1).nullable().optional(),
});

export async function saveCategory(id: string | null, raw: unknown): Promise<ActionResult> {
  return tracked<ActionResult>(id ? "update" : "create", "Category", async () => {
    const parsed = categorySchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

    const { workspace } = await requireWrite();
    const input = parsed.data;

    if (id && input.parentId === id) {
      return { ok: false, error: "A category can't be its own group." };
    }

    // Only two levels: a category that already has children can't also be a child.
    if (input.parentId) {
      const parent = await db.category.findFirst({
        where: { id: input.parentId, workspaceId: workspace.id },
        select: { parentId: true },
      });
      if (!parent) return { ok: false, error: "Group not found." };
      if (parent.parentId) return { ok: false, error: "Categories can only nest one level deep." };
    }

    if (id) {
      const hasChildren = await db.category.count({ where: { parentId: id } });
      if (hasChildren > 0 && input.parentId) {
        return { ok: false, error: "This category has items inside it, so it can't move into another group." };
      }
    }

    const data = {
      name: input.name,
      nameAr: input.nameAr || null,
      color: input.color,
      icon: input.icon,
      kind: input.kind,
      parentId: input.parentId || null,
    };

    if (id) {
      const existing = await db.category.findFirst({ where: { id, workspaceId: workspace.id } });
      if (!existing) return { ok: false, error: "Not found." };
      await db.category.update({ where: { id }, data });
    } else {
      const count = await db.category.count({ where: { workspaceId: workspace.id } });
      await db.category.create({ data: { ...data, workspaceId: workspace.id, sortOrder: count } });
    }

    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

export async function removeCategory(id: string): Promise<ActionResult<{ archived: boolean }>> {
  return tracked<ActionResult<{ archived: boolean }>>("delete", "Category", async () => {
    const { workspace } = await requireWrite();
    const category = await db.category.findFirst({ where: { id, workspaceId: workspace.id } });
    if (!category) return { ok: false, error: "Not found." };

    const children = await db.category.count({ where: { parentId: id, archived: false } });
    if (children > 0) {
      return { ok: false, error: "Empty this group first — it still has categories inside it." };
    }

    const inUse =
      (await db.transaction.count({ where: { categoryId: id } })) > 0 ||
      (await db.plan.count({ where: { categoryId: id } })) > 0;

    if (inUse) {
      await db.category.update({ where: { id }, data: { archived: true } });
    } else {
      await db.category.delete({ where: { id } });
    }

    revalidateEverything();
    return { ok: true, data: { archived: inUse } };
  });
}

export async function restoreCategory(id: string): Promise<ActionResult> {
  return tracked<ActionResult>("update", "Category", async () => {
    const { workspace } = await requireWrite();
    const category = await db.category.findFirst({ where: { id, workspaceId: workspace.id } });
    if (!category) return { ok: false, error: "Not found." };

    await db.category.update({ where: { id }, data: { archived: false } });
    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

// ─────────────────────────────────────────────────────────────
// Accounts
// ─────────────────────────────────────────────────────────────

const accountSchema = z.object({
  name,
  nameAr,
  /** What lists show instead of the full name. */
  shortName: z.string().trim().max(14).nullable().optional(),
  color,
  icon,
  type: z.enum(ACCOUNT_TYPES),
  currency: z.string().trim().length(3),
  openingBalance: z.number().int().min(-MAX_MINOR).max(MAX_MINOR),
  creditLimit: z.number().int().min(0).max(MAX_MINOR).nullable().optional(),
  statementDay: z.number().int().min(1).max(31).nullable().optional(),
  dueDay: z.number().int().min(1).max(31).nullable().optional(),
  /** Card only: the account its payments leave. */
  payFromAccountId: z.string().min(1).nullable().optional(),
  includeInTotals: z.boolean().default(true),
});

export async function saveAccount(id: string | null, raw: unknown): Promise<ActionResult> {
  return tracked<ActionResult>(id ? "update" : "create", "Account", async () => {
    const parsed = accountSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

    const { workspace } = await requireWrite();
    const input = parsed.data;

    const data = {
      name: input.name,
      nameAr: input.nameAr || null,
      shortName: input.shortName || null,
      color: input.color,
      icon: input.icon,
      type: input.type,
      currency: input.currency.toUpperCase(),
      openingBalance: input.openingBalance,
      // Card-only fields are cleared when the type isn't a card, so a account
      // that used to be a card doesn't keep a stale limit.
      creditLimit: input.type === "card" ? (input.creditLimit ?? null) : null,
      statementDay: input.type === "card" ? (input.statementDay ?? null) : null,
      dueDay: input.type === "card" ? (input.dueDay ?? null) : null,
      payFromAccountId: input.type === "card" ? (input.payFromAccountId ?? null) : null,
      includeInTotals: input.includeInTotals,
    };

    if (data.payFromAccountId) {
      const payer = await db.account.findFirst({
        where: { id: data.payFromAccountId, workspaceId: workspace.id, type: { not: "card" } },
        select: { id: true },
      });
      if (!payer) return { ok: false, error: "Account not found." };
    }

    if (id) {
      const existing = await db.account.findFirst({ where: { id, workspaceId: workspace.id } });
      if (!existing) return { ok: false, error: "Not found." };
      await db.account.update({ where: { id }, data });
    } else {
      const count = await db.account.count({ where: { workspaceId: workspace.id } });
      await db.account.create({ data: { ...data, workspaceId: workspace.id, sortOrder: count } });
    }

    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

export async function removeAccount(id: string): Promise<ActionResult<{ archived: boolean }>> {
  return tracked<ActionResult<{ archived: boolean }>>("delete", "Account", async () => {
    const { workspace } = await requireWrite();
    const account = await db.account.findFirst({ where: { id, workspaceId: workspace.id } });
    if (!account) return { ok: false, error: "Not found." };

    // Transactions restrict deletion of their account at the database level, so
    // an account with any history can only ever be archived.
    const inUse =
      (await db.transaction.count({
        where: { OR: [{ accountId: id }, { toAccountId: id }] },
      })) > 0 || (await db.plan.count({ where: { accountId: id } })) > 0;

    if (inUse) {
      await db.account.update({ where: { id }, data: { archived: true } });
    } else {
      await db.account.delete({ where: { id } });
    }

    revalidateEverything();
    return { ok: true, data: { archived: inUse } };
  });
}

export async function restoreAccount(id: string): Promise<ActionResult> {
  return tracked<ActionResult>("update", "Account", async () => {
    const { workspace } = await requireWrite();
    const account = await db.account.findFirst({ where: { id, workspaceId: workspace.id } });
    if (!account) return { ok: false, error: "Not found." };

    await db.account.update({ where: { id }, data: { archived: false } });
    revalidateEverything();
    return { ok: true, data: undefined };
  });
}

/** The switch on an account: does it count towards the total? */
export async function setAccountCounts(id: string, includeInTotals: boolean): Promise<ActionResult> {
  return tracked<ActionResult>("update", "Account", async () => {
    const { workspace } = await requireWrite();
    const account = await db.account.findFirst({ where: { id, workspaceId: workspace.id } });
    if (!account) return { ok: false, error: "Not found." };

    await db.account.update({ where: { id }, data: { includeInTotals: includeInTotals === true } });
    revalidateEverything();
    return { ok: true, data: undefined };
  });
}
