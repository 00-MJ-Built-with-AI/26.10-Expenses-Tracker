import { db } from "./db";
import { convert } from "./money";
import type { PlainDate } from "./dates";

/**
 * The rate to use for a transaction: the most recent one entered on or before
 * its date. Rates are entered by hand — no external API, so no key to manage,
 * no rate limit, and no surprise when a free tier disappears.
 *
 * Returns 1 when the currencies match or when no rate has been entered yet;
 * the caller can flag the second case if it matters.
 */
export async function getRate(
  workspaceId: string,
  from: string,
  to: string,
  date: PlainDate,
): Promise<{ rate: number; missing: boolean }> {
  if (from.toUpperCase() === to.toUpperCase()) return { rate: 1, missing: false };

  const direct = await db.exchangeRate.findFirst({
    where: { workspaceId, fromCurrency: from, toCurrency: to, date: { lte: date } },
    orderBy: { date: "desc" },
  });
  if (direct) return { rate: direct.rate, missing: false };

  // An inverse rate is just as good — 1 USD = 0.709 JOD means 1 JOD = 1/0.709 USD.
  const inverse = await db.exchangeRate.findFirst({
    where: { workspaceId, fromCurrency: to, toCurrency: from, date: { lte: date } },
    orderBy: { date: "desc" },
  });
  if (inverse && inverse.rate !== 0) return { rate: 1 / inverse.rate, missing: false };

  return { rate: 1, missing: true };
}

/** Amount in `currency` expressed in the workspace's reporting currency. */
export async function toBaseAmount(
  workspaceId: string,
  amount: number,
  currency: string,
  baseCurrency: string,
  date: PlainDate,
): Promise<{ baseAmount: number; fxRate: number | null }> {
  if (currency.toUpperCase() === baseCurrency.toUpperCase()) {
    return { baseAmount: amount, fxRate: null };
  }
  const { rate } = await getRate(workspaceId, currency, baseCurrency, date);
  return { baseAmount: convert(amount, currency, baseCurrency, rate), fxRate: rate };
}
