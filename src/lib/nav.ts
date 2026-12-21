/**
 * The desktop menu's order and width.
 *
 * Kept in cookies rather than the database because they describe a screen, not
 * a person — and because the server can read them, so the page arrives already
 * laid out instead of jumping once the browser catches up.
 */
export const NAV_IDS = [
  "home", "overview", "transactions", "plans", "debts", "accounts", "reports", "history", "settings",
] as const;
export type NavId = (typeof NAV_IDS)[number];

export const NAV_ORDER_COOKIE = "nav_order";
export const NAV_WIDTH_COOKIE = "nav_width";

export const NAV_MIN = 68;
export const NAV_MAX = 380;
export const NAV_DEFAULT = 220;
/** Narrower than this there's no room for words, so only icons are shown. */
export const NAV_ICONS_BELOW = 140;

/**
 * A saved order, repaired: unknown ids dropped, and any screen added since put
 * after its usual neighbour rather than out of sight at the end.
 */
export function parseNavOrder(raw: string | undefined): NavId[] {
  const isId = (id: string): id is NavId => (NAV_IDS as readonly string[]).includes(id);
  const order = [...new Set((raw ?? "").split(".").filter(isId))];
  if (order.length === 0) return [...NAV_IDS];
  NAV_IDS.forEach((id, index) => {
    if (order.includes(id)) return;
    order.splice(index === 0 ? 0 : order.indexOf(NAV_IDS[index - 1]) + 1, 0, id);
  });
  return order;
}

export function clampNavWidth(raw: unknown): number {
  const width = Math.round(Number(raw));
  if (!Number.isFinite(width) || width <= 0) return NAV_DEFAULT;
  return Math.min(NAV_MAX, Math.max(NAV_MIN, width));
}
