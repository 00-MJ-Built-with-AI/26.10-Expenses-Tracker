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
