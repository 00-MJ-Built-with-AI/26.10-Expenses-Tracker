/** The grouping itself, on its own so it can be checked without a database. */

type Named = { name: string; nameAr: string | null; shortName?: string | null };

export type LooseEntry = {
  id: string;
  type: string;
  date: string;
  baseAmount: number;
  payee: string | null;
  note: string | null;
  planId: string | null;
  plan: { title: string; titleAr: string | null; categoryId: string | null } | null;
  account: Named;
  area: (Named & { color: string }) | null;
};

export type EntryGroup = {
  key: string;
  type: "expense" | "income";
  /** Null when nothing was ever written on it. */
  title: string | null;
  titleAr: string | null;
  note: string | null;
  ids: string[];
  from: string;
  to: string;
  total: number;
  account: Named;
  area: (Named & { color: string }) | null;
  /** The plan's own category, or what the same name was filed under before. */
  suggestion: string | null;
};

/** What makes two entries the same thing: their plan, else their name. */
export function entryKeys({ type, payee }: { type: string; payee: string | null }) {
  const name = payee?.trim().toLowerCase();
  return { name: name ? `${type}:${name}` : null };
}

export function groupEntries(
  entries: LooseEntry[],
  known: Map<string, string>,
  usable: Set<string>,
): EntryGroup[] {
  const groups = new Map<string, EntryGroup>();
  for (const entry of entries) {
    const { name } = entryKeys(entry);
    const key = entry.planId ?? name ?? entry.id;
    const group = groups.get(key);
    if (group) {
      group.ids.push(entry.id);
      group.total += entry.baseAmount;
      if (entry.date < group.from) group.from = entry.date;
      if (entry.date > group.to) group.to = entry.date;
      continue;
    }
    const guess = entry.plan?.categoryId ?? (name ? known.get(name) : undefined);
    groups.set(key, {
      key,
      type: entry.type === "income" ? "income" : "expense",
      title: entry.plan?.title ?? entry.payee,
      titleAr: entry.plan?.titleAr ?? null,
      note: entry.note,
      ids: [entry.id],
      from: entry.date,
      to: entry.date,
      total: entry.baseAmount,
      account: entry.account,
      area: entry.area,
      suggestion: guess && usable.has(guess) ? guess : null,
    });
  }
  // Biggest first: the first few picks put most of the reports right.
  return [...groups.values()].sort((a, b) => b.total - a.total || b.to.localeCompare(a.to));
}
