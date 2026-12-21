import type { MouseEvent } from "react";

/**
 * Whether a click landed on the row itself, rather than on something in the row
 * with a job of its own. React also reports clicks inside a menu or dialog the
 * row opened, even though they're elsewhere on the page; those aren't the row's.
 */
export function isRowClick(event: MouseEvent<HTMLElement>): boolean {
  const target = event.target as HTMLElement;
  return (
    event.currentTarget.contains(target) &&
    !target.closest('button, a, input, select, textarea, label, [role="dialog"]') &&
    // Selecting a figure to copy it isn't a click.
    !window.getSelection()?.toString()
  );
}
