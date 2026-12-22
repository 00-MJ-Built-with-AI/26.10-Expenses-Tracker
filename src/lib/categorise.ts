/**
 * Entries nobody has put a category on, gathered so one pick settles as many
 * as it honestly can: all payments of one plan, or everything under one name.
 */

import { LOOSE_ON_CARD } from "./card";
import { db } from "./db";
import { entryKeys, groupEntries, type EntryGroup } from "./categorise-group";

const missing = (workspaceId: string) => ({
  workspaceId,
  type: { in: ["expense", "income"] },
  categoryId: null,
  NOT: LOOSE_ON_CARD,
});

export function countUncategorised(workspaceId: string): Promise<number> {
  return db.transaction.count({ where: missing(workspaceId) });
}

export async function getUncategorised(workspaceId: string): Promise<EntryGroup[]> {
  const [entries, named, live] = await Promise.all([
    db.transaction.findMany({
      where: missing(workspaceId),
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      select: {
        id: true, type: true, date: true, baseAmount: true, payee: true, note: true, planId: true,
        plan: { select: { title: true, titleAr: true, categoryId: true } },
        account: { select: { name: true, nameAr: true, shortName: true } },
        area: { select: { name: true, nameAr: true, color: true } },
      },
    }),
    db.transaction.findMany({
      where: { workspaceId, categoryId: { not: null }, payee: { not: null }, type: { in: ["expense", "income"] } },
      orderBy: { date: "desc" },
      select: { type: true, payee: true, planId: true, categoryId: true },
    }),
    db.category.findMany({ where: { workspaceId, archived: false }, select: { id: true } }),
  ]);

  // What the same name was filed under last time.
  const known = new Map<string, string>();
  for (const entry of named) {
    const { name } = entryKeys(entry);
    if (name && !known.has(name)) known.set(name, entry.categoryId!);
  }
  return groupEntries(entries, known, new Set(live.map((category) => category.id)));
}
