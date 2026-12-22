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

function whole(text: string, min: number, max: number, fallback: number) {
  const n = Number(text);
  return text && Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

export function parseWhatIf(raw: string | undefined): WhatIf {
  const [amount, day, first] = (raw ?? "").split("_");
  return {
    amount: whole(amount, 0, 1e12, 0),
    day: whole(day, 1, 31, 1),
    first: /^\d{4}-\d{2}$/.test(first ?? "") ? first : null,
  };
}

/** Something you haven't bought, to see what it would do. */
export type Purchase = {
  /** Minor units. 0 = not trying anything. */
  price: number;
  /** 1 = paid at once, otherwise that many equal months. */
  parts: number;
  /** Day of the first payment. Null = today. */
  first: PlainDate | null;
};

export const INSTALLMENT_CHOICES = [1, 2, 3, 4, 6, 9, 10, 12, 18, 24, 36, 48];

export const PURCHASE_COOKIE = "overview_buy";

export const formatPurchase = ({ price, parts, first }: Purchase) => `${price}_${parts}_${first ?? ""}`;

export function parsePurchase(raw: string | undefined): Purchase {
  const [price, parts, first] = (raw ?? "").split("_");
  return {
    price: whole(price, 0, 1e12, 0),
    parts: INSTALLMENT_CHOICES.find((n) => String(n) === parts) ?? 1,
    first: isPlainDate(first) ? first : null,
  };
}
