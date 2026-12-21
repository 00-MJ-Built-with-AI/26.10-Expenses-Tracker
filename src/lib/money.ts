/**
 * Money handling.
 *
 * Every amount in this app is an INTEGER in the currency's minor unit.
 * The Jordanian dinar has THREE decimal places — 1 JOD = 1000 fils — which is
 * exactly the kind of detail that breaks apps written for two-decimal dollars.
 * Floats are never used for money: 0.1 + 0.2 !== 0.3, and that error compounds
 * across an installment schedule.
 *
 *   12.750 JOD  →  12750 (fils)
 *   12.75  USD  →  1275  (cents)
 */

export type CurrencyCode = string;

type CurrencyInfo = {
  /** Number of decimal places in the currency's minor unit. */
  decimals: number;
  /** Short symbol used when a compact display is wanted. */
  symbol: string;
  nameEn: string;
  nameAr: string;
};

export const CURRENCIES: Record<string, CurrencyInfo> = {
  JOD: { decimals: 3, symbol: "JD", nameEn: "Jordanian Dinar", nameAr: "دينار أردني" },
  USD: { decimals: 2, symbol: "$", nameEn: "US Dollar", nameAr: "دولار أمريكي" },
  EUR: { decimals: 2, symbol: "€", nameEn: "Euro", nameAr: "يورو" },
  SAR: { decimals: 2, symbol: "SR", nameEn: "Saudi Riyal", nameAr: "ريال سعودي" },
  AED: { decimals: 2, symbol: "AED", nameEn: "UAE Dirham", nameAr: "درهم إماراتي" },
  EGP: { decimals: 2, symbol: "E£", nameEn: "Egyptian Pound", nameAr: "جنيه مصري" },
  GBP: { decimals: 2, symbol: "£", nameEn: "British Pound", nameAr: "جنيه إسترليني" },
  KWD: { decimals: 3, symbol: "KD", nameEn: "Kuwaiti Dinar", nameAr: "دينار كويتي" },
  BHD: { decimals: 3, symbol: "BD", nameEn: "Bahraini Dinar", nameAr: "دينار بحريني" },
  TND: { decimals: 3, symbol: "DT", nameEn: "Tunisian Dinar", nameAr: "دينار تونسي" },
};

const FALLBACK: CurrencyInfo = { decimals: 2, symbol: "", nameEn: "", nameAr: "" };

export function currencyInfo(code: CurrencyCode): CurrencyInfo {
  return CURRENCIES[code?.toUpperCase()] ?? FALLBACK;
}

export function decimalsFor(code: CurrencyCode): number {
  return currencyInfo(code).decimals;
}

/** 10^decimals — how many minor units make one major unit. */
export function minorPerMajor(code: CurrencyCode): number {
  return 10 ** decimalsFor(code);
}

/**
 * Convert a major-unit value (what a person types: 12.75) into minor units.
 * Rounds half away from zero so 0.005 → 0.01 rather than banker's rounding.
 */
export function toMinor(major: number, code: CurrencyCode): number {
  if (!Number.isFinite(major)) return 0;
  const factor = minorPerMajor(code);
  const scaled = major * factor;
  return scaled < 0 ? -Math.round(Math.abs(scaled)) : Math.round(scaled);
}

/** Convert minor units back to a major-unit number, for display or export only. */
export function toMajor(minor: number, code: CurrencyCode): number {
  return minor / minorPerMajor(code);
}

/**
 * Parse free-typed text into minor units. Tolerates thousands separators,
 * Arabic-Indic digits, the Arabic decimal separator, and a comma used as a
 * decimal point. Returns null when there's no number in there at all.
 */
export function parseAmount(input: string, code: CurrencyCode): number | null {
  if (input == null) return null;

  // Arabic-Indic (٠-٩) and Eastern Arabic-Indic (۰-۹) digits → ASCII.
  let s = input.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  s = s.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  // Arabic decimal separator and thousands separator.
  s = s.replace(/٫/g, ".").replace(/٬/g, "");
  s = s.replace(/\u200e/g, "").trim();

  const negative = /^-/.test(s) || /\(.*\)/.test(s);
  s = s.replace(/[()\-+]/g, "");
  // Strip anything that isn't a digit or a separator.
  s = s.replace(/[^\d.,]/g, "");
  if (!s) return null;

  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (/^\d{1,3}(,\d{3})+$/.test(s)) {
    // "1,500" — exactly how this app writes fifteen hundred, so it must read
    // back as that and not as one and a half.
    s = s.replace(/,/g, "");
  } else if (lastComma > lastDot) {
    // "1.234,56" — comma is the decimal separator.
    s = s.replace(/\./g, "").replace(",", ".");
  } else {
    // "1,234.56" — comma is a thousands separator.
    s = s.replace(/,/g, "");
  }

  const value = Number.parseFloat(s);
  if (!Number.isFinite(value)) return null;

  const minor = toMinor(value, code);
  return negative ? -minor : minor;
}

type FormatOptions = {
  /** "en" | "ar" — Arabic uses Latin digits deliberately; see below. */
  locale?: string;
  /** Show the currency code/symbol. Default true. */
  showCurrency?: boolean;
  /** Force a leading + on positive values. */
  signed?: boolean;
};

/**
 * Format minor units for display: 500, 500.5, 500.25 — never 500.000. Only the
 * decimals that carry information are shown, up to what the currency has.
 *
 * Arabic uses the `-u-nu-latn` extension so figures render as 1,250.5 rather
 * than ١٬٢٥٠٫٥. Arabic-speaking users overwhelmingly read financial figures in
 * Latin numerals, and mixing numeral systems in a ledger is hard to scan.
 */
export function formatMoney(minor: number, code: CurrencyCode, options: FormatOptions = {}): string {
  const { locale = "en", showCurrency = true, signed = false } = options;
  const decimals = decimalsFor(code);
  const value = toMajor(minor, code);

  const intlLocale = locale === "ar" ? "ar-JO-u-nu-latn" : "en-US";

  const formatted = new Intl.NumberFormat(intlLocale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  }).format(Math.abs(value));

  const bare = minor < 0 ? "-" : signed && minor > 0 ? "+" : "";
  // In right-to-left text a bare sign drifts to the far side of the number
  // ("500-"). A left-to-right mark in front keeps it where it belongs.
  const sign = bare && locale === "ar" ? `\u200e${bare}` : bare;
  if (!showCurrency) return `${sign}${formatted}`;

  const label = locale === "ar" ? arabicCurrencyLabel(code) : code.toUpperCase();
  return `${sign}${formatted} ${label}`;
}

function arabicCurrencyLabel(code: CurrencyCode): string {
  const map: Record<string, string> = {
    JOD: "د.أ",
    USD: "$",
    EUR: "€",
    SAR: "ر.س",
    AED: "د.إ",
    EGP: "ج.م",
    GBP: "£",
    KWD: "د.ك",
    BHD: "د.ب",
    TND: "د.ت",
  };
  return map[code?.toUpperCase()] ?? code;
}

/**
 * Convert between currencies. `rate` is how many units of `to` one unit of
 * `from` buys. Handles the decimal-place difference between the two currencies,
 * which is the part that silently corrupts JOD ⇄ USD conversions.
 */
export function convert(
  minor: number,
  from: CurrencyCode,
  to: CurrencyCode,
  rate: number,
): number {
  if (from.toUpperCase() === to.toUpperCase()) return minor;
  const major = toMajor(minor, from);
  return toMinor(major * rate, to);
}

/**
 * Split a total into `parts` equal instalments without losing or inventing a
 * single fil. The rounding remainder lands on the LAST part, so the schedule
 * always adds back up to the exact total.
 *
 *   splitEvenly(1000, 3) → [333, 333, 334]
 */
export function splitEvenly(total: number, parts: number): number[] {
  if (parts <= 0) return [];
  const base = Math.floor(Math.abs(total) / parts);
  const sign = total < 0 ? -1 : 1;
  const result = Array<number>(parts).fill(base * sign);
  const remainder = Math.abs(total) - base * parts;
  result[parts - 1] = (base + remainder) * sign;
  return result;
}

/** Sum helper that keeps the integer contract explicit at call sites. */
export function sumMinor(values: Iterable<number>): number {
  let total = 0;
  for (const v of values) total += v;
  return total;
}

/**
 * Largest amount a single transaction can hold. Amounts are 32-bit integers so
 * they stay JSON-safe and map to Postgres `integer` on deploy — about 2.1
 * million JOD per transaction, far above anything this app is for.
 */
export const MAX_MINOR = 2_147_483_647;

export function isValidAmount(minor: number): boolean {
  return Number.isInteger(minor) && Math.abs(minor) <= MAX_MINOR;
}
