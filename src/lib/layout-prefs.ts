import { cookies } from "next/headers";

/** Column widths the user dragged for a screen, as relative sizes. */
export async function columnWidths(id: string, defaults: number[]): Promise<number[]> {
  const raw = (await cookies()).get(`cols_${id}`)?.value;
  const saved = (raw ?? "").split("_").map(Number);
  // A screen that has gained or lost a column since starts again from scratch.
  return saved.length === defaults.length && saved.every((n) => Number.isFinite(n) && n > 0) ? saved : defaults;
}

/** How many cards a screen shows side by side. */
export async function cardColumns(id: string, fallback: number): Promise<number> {
  const saved = Number((await cookies()).get(`cards_${id}`)?.value);
  return Number.isInteger(saved) && saved >= 1 && saved <= 5 ? saved : fallback;
}
