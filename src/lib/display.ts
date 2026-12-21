import type { Locale } from "./i18n";

type Named = { name: string; nameAr?: string | null; shortName?: string | null };
type Titled = { title: string; titleAr?: string | null };

/**
 * Areas, categories and accounts carry an optional Arabic name. Falling back to
 * the English one keeps the app usable when a user adds something without
 * translating it — which is most of the time.
 */
export function displayName(item: Named | null | undefined, locale: Locale): string {
  if (!item) return "";
  // Accounts can carry a short name, and when one is set it's the name to use.
  if (item.shortName) return item.shortName;
  return fullName(item, locale);
}

/** The unabbreviated name, for an account's own screen and its editor. */
export function fullName(item: Named | null | undefined, locale: Locale): string {
  if (!item) return "";
  return locale === "ar" && item.nameAr ? item.nameAr : item.name;
}

export function displayTitle(item: Titled | null | undefined, locale: Locale): string {
  if (!item) return "";
  return locale === "ar" && item.titleAr ? item.titleAr : item.title;
}
