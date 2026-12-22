/**
 * "Expenses Backup - 2026-12-22 Tuesday 15-04.json"
 *
 * Date first, so a folder of them sorts itself oldest to newest. The time uses
 * a dash because Windows doesn't allow a colon in a file name.
 */
export function backupFileName(at: Date, label = "Expenses Backup"): string {
  const two = (n: number) => String(n).padStart(2, "0");
  const date = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
  const day = new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(at);
  return `${label} - ${date} ${day} ${two(at.getHours())}-${two(at.getMinutes())}.json`;
}

/** Marks the ones the app saves by itself, apart from the ones you download. */
export const DAILY_LABEL = "Expenses Backup (daily)";

const KEEP_DAYS = 30;
const DAILY = /^Expenses Backup \(daily\) - (\d{4}-\d{2}-\d{2}) [A-Z][a-z]+ \d{2}-\d{2}\.json$/;

/** The day a file was saved for, or null when it isn't one of ours. */
export const dayOfBackup = (name: string): string | null => DAILY.exec(name)?.[1] ?? null;

/** What to clear out: all but the last file of each day, and days past the 30th. */
export function filesToDrop(names: string[]): string[] {
  const days = new Set<string>();
  return names
    .filter((name) => dayOfBackup(name))
    .sort()
    .reverse()
    .filter((name) => {
      const day = dayOfBackup(name)!;
      if (days.has(day) || days.size >= KEEP_DAYS) return true;
      days.add(day);
      return false;
    });
}

/** "Dec 23, 2:05 PM" — when a backup was saved, on this computer's clock. */
export function formatSaved(at: number, locale: string): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-JO-u-nu-latn" : "en-US", {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(at);
}
