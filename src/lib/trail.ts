/**
 * Where you were, for Escape and the back arrows.
 *
 * The browser's own Back retraces every step, including the form you just
 * saved. This remembers screens instead: opening a plan from Home returns to
 * Home, opening it from Plans returns to Plans, and a form is forgotten the
 * moment it's left. Browser-only state, so it starts fresh with each load.
 */

type Stop = { url: string; y: number };

let trail: Stop[] = [];
let restore: number | null = null;
let guard: (() => boolean) | null = null;

const pathOf = (url: string) => url.split("?")[0];
const isForm = (path: string) => /\/(edit|new)$/.test(path);

/** The screen a page belongs under, or null for one that stands on its own. */
export function parentOf(path: string): string | null {
  if (/^\/plans\/./.test(path)) return "/plans";
  if (/^\/accounts\/./.test(path)) return "/accounts";
  if (/^\/settings\/./.test(path)) return "/settings";
  return null;
}

/** Note an arrival. Returns where to scroll to, when this is a return. */
export function arrive(url: string): number | null {
  const path = pathOf(url);
  const known = trail.findIndex((stop) => pathOf(stop.url) === path);
  if (known >= 0) trail = trail.slice(0, known);
  else while (trail.length > 0 && isForm(pathOf(trail[trail.length - 1].url))) trail.pop();
  trail.push({ url, y: 0 });
  if (trail.length > 30) trail.shift();

  const y = restore;
  restore = null;
  return y;
}

export function noteScroll(y: number) {
  const here = trail[trail.length - 1];
  if (here) here.y = y;
}

/**
 * A form with unsaved changes sets this. It's asked before leaving, and
 * returns true to stay put while it checks with the user.
 */
export function setLeaveGuard(next: (() => boolean) | null) {
  guard = next;
}

/** Screens Escape never leaves: the first one, and the ones before signing in. */
const isEnd = (path: string) => path === "/" || /^\/(login|register|invite)/.test(path);

/** Go back one screen, or Home. Returns false where there's nowhere further. */
export function goBack(push: (url: string) => void, path: string): boolean {
  if (isEnd(path)) return false;
  if (guard?.()) return true;

  const previous = trail.length > 1 ? trail[trail.length - 2] : null;
  restore = previous?.y ?? 0;
  push(previous?.url ?? parentOf(path) ?? "/");
  return true;
}
