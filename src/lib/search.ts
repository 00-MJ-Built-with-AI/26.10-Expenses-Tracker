/**
 * Folds case, Arabic-Indic digits and Arabic diacritics/alef variants away, so
 * "صيدلية" matches "صَيدلية" and "groceries" matches "Groceries".
 */
export function normalise(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u064B-\u065F\u0670]/g, "") // harakat, and the hamza NFKD splits off أ
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim();
}
