"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { requireWrite } from "@/lib/workspace";
import { isLocale, LOCALE_COOKIE } from "@/lib/i18n";
import { MAX_MINOR } from "@/lib/money";
import type { ActionResult } from "./transactions";

/** Language is a per-device choice, so it lives in a cookie, not the database. */
export async function setLocale(locale: string): Promise<ActionResult> {
  if (!isLocale(locale)) return { ok: false, error: "Unknown language." };

  const store = await cookies();
  store.set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });

  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

const workspaceSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  currency: z.string().trim().length(3).optional(),
  monthStartDay: z.number().int().min(1).max(28).optional(),
  /** Null goes back to "whichever area was used last". */
  defaultAreaId: z.string().min(1).nullable().optional(),
  /** Minor units a month. 0 leaves day-to-day spending out of the forecast. */
  everydaySpending: z.number().int().min(0).max(MAX_MINOR).optional(),
});

export async function updateWorkspace(raw: unknown): Promise<ActionResult> {
  const parsed = workspaceSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Invalid input" };

  const { workspace } = await requireWrite();
  if (parsed.data.defaultAreaId) {
    const area = await db.area.findFirst({
      where: { id: parsed.data.defaultAreaId, workspaceId: workspace.id },
      select: { id: true },
    });
    if (!area) return { ok: false, error: "Not found." };
  }

  await db.workspace.update({
    where: { id: workspace.id },
    data: {
      ...(parsed.data.name ? { name: parsed.data.name } : {}),
      ...(parsed.data.currency ? { currency: parsed.data.currency.toUpperCase() } : {}),
      ...(parsed.data.monthStartDay ? { monthStartDay: parsed.data.monthStartDay } : {}),
      ...(parsed.data.defaultAreaId !== undefined ? { defaultAreaId: parsed.data.defaultAreaId } : {}),
      ...(parsed.data.everydaySpending !== undefined ? { everydaySpending: parsed.data.everydaySpending } : {}),
    },
  });

  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}
