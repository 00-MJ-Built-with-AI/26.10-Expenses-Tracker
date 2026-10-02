"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

type SheetProps = {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  /** Rendered at the top-end corner, next to the close button. */
  action?: ReactNode;
  children: ReactNode;
  /** Stops the sheet growing past this height; content scrolls inside. */
  className?: string;
};

/**
 * Rises from the bottom edge on a phone, because that's where the thumb is —
 * a centred dialog puts every control out of reach. On a desktop the opposite
 * is true: there's no thumb, the pointer is already mid-screen, and a panel
 * glued to the bottom of a 1400px window looks broken. So it becomes a centred
 * modal from `md` up.
 */
export function Sheet({ open, onClose, title, action, children, className }: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const panel = panelRef.current;
    const previouslyFocused = document.activeElement as HTMLElement | null;

    const focusables = () =>
      panel
        ? [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
            (element) => element.offsetParent !== null,
          )
        : [];

    // Don't steal focus from a field that asked for it with autoFocus.
    if (panel && !panel.contains(document.activeElement)) {
      (focusables()[0] ?? panel).focus({ preventScroll: true });
    }

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab") return;

      // Keep Tab inside the dialog. Without this, tabbing walks out into the
      // page behind — which is still visible and still clickable to a keyboard
      // or screen-reader user, even though it looks disabled.
      const items = focusables();
      if (items.length === 0) {
        event.preventDefault();
        return;
      }

      const first = items[0];
      const last = items[items.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    // Freeze the page behind the sheet so scrolling the sheet doesn't scroll it.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      // Send focus back where it came from, so closing a sheet doesn't dump
      // the user at the top of the document.
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 animate-fade-in bg-black/60 backdrop-blur-sm"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className={cn(
          "relative flex max-h-[92vh] w-full max-w-lg animate-sheet-up flex-col",
          "rounded-t-2xl border border-line bg-surface pb-[env(safe-area-inset-bottom)] shadow-2xl",
          "md:max-h-[85vh] md:animate-pop-in md:rounded-2xl md:pb-0",
          className,
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div className="min-w-0 flex-1 truncate text-base font-semibold">{title}</div>
          <div className="flex shrink-0 items-center gap-1">
            {action}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-muted transition hover:bg-surface2 hover:text-ink"
              aria-label="Close"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
