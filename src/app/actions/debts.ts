"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { requireWrite } from "@/lib/workspace";
import { DEBT_DIRECTIONS } from "@/lib/enums";
import { MAX_MINOR } from "@/lib/money";
import type { ActionResult } from "./transactions";

const plainDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export async function savePerson(id: string | null, raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = z
    .object({
      name: z.string().trim().min(1).max(60),
      phone: z.string().trim().max(40).nullable().optional(),
      note: z.string().trim().max(200).nullable().optional(),
    })
    .safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Invalid input" };

  const { workspace } = await requireWrite();
  const data = {
    name: parsed.data.name,
    phone: parsed.data.phone || null,
    note: parsed.data.note || null,
  };

  const person = id
    ? await db.person.update({ where: { id }, data, select: { id: true } })
    : await db.person.create({ data: { ...data, workspaceId: workspace.id }, select: { id: true } });

  revalidatePath("/", "layout");
  return { ok: true, data: person };
}

export async function removePerson(id: string): Promise<ActionResult> {
  const { workspace } = await requireWrite();
  const person = await db.person.findFirst({ where: { id, workspaceId: workspace.id } });
  if (!person) return { ok: false, error: "Not found." };

  await db.person.delete({ where: { id } });
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

const debtSchema = z.object({
  personId: z.string().min(1),
  direction: z.enum(DEBT_DIRECTIONS),
  amount: z.number().int().positive().max(MAX_MINOR),
  date: plainDate,
  note: z.string().trim().max(200).nullable().optional(),
});

export async function saveDebt(id: string | null, raw: unknown): Promise<ActionResult> {
  const parsed = debtSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const { workspace } = await requireWrite();
  const input = parsed.data;

  const person = await db.person.findFirst({
    where: { id: input.personId, workspaceId: workspace.id },
    select: { id: true },
  });
  if (!person) return { ok: false, error: "Person not found." };

  const data = {
    personId: input.personId,
    direction: input.direction,
    amount: input.amount,
    date: input.date,
    note: input.note || null,
    currency: workspace.currency,
  };

  if (id) {
    const existing = await db.debtEntry.findFirst({ where: { id, workspaceId: workspace.id } });
    if (!existing) return { ok: false, error: "Not found." };
    await db.debtEntry.update({ where: { id }, data });
  } else {
    await db.debtEntry.create({ data: { ...data, workspaceId: workspace.id } });
  }

  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function removeDebt(id: string): Promise<ActionResult> {
  const { workspace } = await requireWrite();
  const debt = await db.debtEntry.findFirst({ where: { id, workspaceId: workspace.id } });
  if (!debt) return { ok: false, error: "Not found." };

  await db.debtEntry.delete({ where: { id } });
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

/**
 * Record a repayment against a debt.
 *
 * Repayments accumulate in `settledAmount` rather than reducing `amount`, so
 * the original size of the debt stays visible — "200 of 500 repaid" is more
 * useful than a balance that silently shrinks.
 */
export async function settleDebt(
  id: string,
  rawAmount: number,
): Promise<ActionResult<{ fullySettled: boolean }>> {
  const parsed = z.object({ amount: z.number().int().positive().max(MAX_MINOR) }).safeParse({
    amount: rawAmount,
  });
  if (!parsed.success) return { ok: false, error: "Enter a valid amount." };

  const { workspace } = await requireWrite();
  const debt = await db.debtEntry.findFirst({ where: { id, workspaceId: workspace.id } });
  if (!debt) return { ok: false, error: "Not found." };

  const outstanding = debt.amount - debt.settledAmount;
  if (parsed.data.amount > outstanding) {
    return { ok: false, error: "That's more than what's still owed." };
  }

  const settledAmount = debt.settledAmount + parsed.data.amount;
  await db.debtEntry.update({ where: { id }, data: { settledAmount } });

  revalidatePath("/", "layout");
  return { ok: true, data: { fullySettled: settledAmount >= debt.amount } };
}
