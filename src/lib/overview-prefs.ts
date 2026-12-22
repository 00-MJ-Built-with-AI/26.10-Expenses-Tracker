import { isPlainDate, type PlainDate } from "./dates";

/** How the Overview screen was left. Kept in cookies: it describes a screen, not your money. */

export const RANGES = [6, 12, 24, 36, 48];

/** Months folded away, by the day they start. */
export const CLOSED_COOKIE = "overview_closed";

export const formatClosed = (starts: PlainDate[]) => starts.join(".");
export const parseClosed = (raw: string | undefined): PlainDate[] => (raw ?? "").split(".").filter(isPlainDate);

/** A monthly income that isn't real, to see how far it would carry you. */
export type WhatIf = {
  /** Minor units. 0 = not trying anything. */
  amount: number;
  day: number;
  /** "YYYY-MM" of the first payment. Null picks the last one before the money runs out. */
  first: string | null;
};

export const WHAT_IF_COOKIE = "overview_what_if";

export const formatWhatIf = ({ amount, day, first }: WhatIf) => `${amount}_${day}_${first ?? ""}`;

export function parseWhatIf(raw: string | undefined): WhatIf {
  const [amount, day, first] = (raw ?? "").split("_");
  const whole = (text: string, min: number, max: number, fallback: number) => {
    const n = Number(text);
    return text && Number.isInteger(n) && n >= min && n <= max ? n : fallback;
  };
  return {
    amount: whole(amount, 0, 1e12, 0),
    day: whole(day, 1, 31, 1),
    first: /^\d{4}-\d{2}$/.test(first ?? "") ? first : null,
  };
}
