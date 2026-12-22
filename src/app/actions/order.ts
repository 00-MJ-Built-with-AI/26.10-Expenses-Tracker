"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { requireWrite } from "@/lib/workspace";
import { tracked } from "@/lib/tracked";
import type { ActionResult } from "./transactions";

const input = z.object({
  entity: z.enum(["Account", "Area", "Category", "Person", "DebtEntry"]),
  ids: z.array(z.string().min(1)).min(1).max(500),
  moved: z.string().min(1),
});

type Row = { id: string; sortOrder: number };

/** Save a list in the order it was dragged into. */
export async function reorder(
  entity: z.infer<typeof input>["entity"],
  ids: string[],
  moved: string,
): Promise<ActionResult> {
  const parsed = input.safeParse({ entity, ids, moved });
  if (!parsed.success) return { ok: false, error: "Invalid input" };

  return tracked<ActionResult>(
    "update",
    parsed.data.entity,
    async () => {
      const { workspace } = await requireWrite();
      const args = {
        where: { workspaceId: workspace.id, id: { in: parsed.data.ids } },
        select: { id: true, sortOrder: true },
      };
      const rows: Row[] =
        entity === "Account" ? await db.account.findMany(args)
        : entity === "Area" ? await db.area.findMany(args)
        : entity === "Category" ? await db.category.findMany(args)
        : entity === "Person" ? await db.person.findMany(args)
        : await db.debtEntry.findMany(args);

      // Counted from 1: 0 means "never arranged" for people and debts.
      const known = new Map(rows.map((row) => [row.id, row.sortOrder]));
      const changes = [...new Set(parsed.data.ids)]
        .filter((id) => known.has(id))
        .map((id, index) => ({ where: { id }, data: { sortOrder: index + 1 } }))
        .filter(({ where, data }) => known.get(where.id) !== data.sortOrder);

      await db.$transaction(
        changes.map((change) =>
          entity === "Account" ? db.account.update(change)
          : entity === "Area" ? db.area.update(change)
          : entity === "Category" ? db.category.update(change)
          : entity === "Person" ? db.person.update(change)
          : db.debtEntry.update(change),
        ),
      );
      revalidatePath("/", "layout");
      return { ok: true, data: undefined };
    },
    parsed.data.moved,
  );
}

/** Debts back to "whose date comes first". */
export async function sortDebtsByDate(): Promise<ActionResult> {
  return tracked<ActionResult>("update", "Person", async () => {
    const { workspace } = await requireWrite();
    const arranged = { where: { workspaceId: workspace.id, sortOrder: { not: 0 } }, data: { sortOrder: 0 } };
    await db.$transaction([db.person.updateMany(arranged), db.debtEntry.updateMany(arranged)]);
    revalidatePath("/", "layout");
    return { ok: true, data: undefined };
  });
}
