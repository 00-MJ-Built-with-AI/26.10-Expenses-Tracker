"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { dictionaries, type Dictionary } from "./dictionary";
import { DEFAULT_LOCALE, dir, type Locale } from "./index";
import { formatMoney, type CurrencyCode } from "../money";
import { formatDate, formatMonth, type PlainDate } from "../dates";

type I18nValue = {
  locale: Locale;
  t: Dictionary;
  dir: "ltr" | "rtl";
  /** Workspace reporting currency — the default for every money format call. */
  currency: CurrencyCode;
  money: (minor: number, options?: { currency?: CurrencyCode; showCurrency?: boolean; compact?: boolean; signed?: boolean }) => string;
  date: (date: PlainDate, style?: "short" | "medium" | "long") => string;
  month: (date: PlainDate) => string;
};

const I18nContext = createContext<I18nValue | null>(null);

/**
 * The dictionary is imported here rather than passed down from the server:
 * it contains functions for interpolation, and functions can't cross the
 * server/client serialization boundary. Only the locale string travels.
 */
export function I18nProvider({
  locale,
  currency,
  children,
}: {
  locale: Locale;
  currency: CurrencyCode;
  children: ReactNode;
}) {
  const value = useMemo<I18nValue>(() => {
    const t = dictionaries[locale] ?? dictionaries[DEFAULT_LOCALE];
    return {
      locale,
      t,
      dir: dir(locale),
      currency,
      money: (minor, options = {}) =>
        formatMoney(minor, options.currency ?? currency, { locale, ...options }),
      date: (date, style = "medium") => formatDate(date, locale, style),
      month: (date) => formatMonth(date, locale),
    };
  }, [locale, currency]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside <I18nProvider>");
  return value;
}
