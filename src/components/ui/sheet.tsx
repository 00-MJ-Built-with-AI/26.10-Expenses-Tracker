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

/**
 * Every open sheet, innermost last.
 *
 * Sheets stack — a picker opens on top of the form that launched it — and each
 * one listens on `window`. Without this, one Escape closed both, and Enter
 * would have fired the confirm button of a form the user couldn't even see.
 * Only the sheet on top of the stack reacts to a key.
 */
const stack: symbol[] = [];

type SheetProps = {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  /** Rendered at the top-end corner, next to the close button. */
  action?: ReactNode;
  children: ReactNode;
  /**
   * Run when Enter is pressed — the sheet's primary button. Two exceptions: a
   * textarea keeps its line breaks, and a button reached with Tab is pressed
   * rather than overridden, so tabbing to Cancel still means cancel.
   */
  onConfirm?: () => void;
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
export function Sheet({ open, onClose, title, action, children, onConfirm, className }: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  // Callbacks live in refs so the effect below depends on `open` alone. A
  // caller passing an inline arrow for onClose would otherwise tear the whole
  // effect down and set it up again on every single render — re-running the
  // focus grab and shuffling this sheet back to the top of the stack.
  const onCloseRef = useRef(onClose);
  const onConfirmRef = useRef(onConfirm);
  useEffect(() => {
    onCloseRef.current = onClose;
    onConfirmRef.current = onConfirm;
  });

  useEffect(() => {
    if (!open) return;

    const panel = panelRef.current;
    const previouslyFocused = document.activeElement as HTMLElement | null;

    const token = Symbol("sheet");
    stack.push(token);
    const isTopmost = () => stack[stack.length - 1] === token;

    const focusables = () =>
      panel
        ? [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
            (element) => element.offsetParent !== null,
          )
        : [];

    // Don't steal focus from a field that asked for it with autoFocus. Otherwise
    // focus the panel itself, never its first button: that is the close button,
    // and Enter would then dismiss the very dialog it was meant to confirm.
    if (panel && !panel.contains(document.activeElement)) {
      panel.focus({ preventScroll: true });
    }

    // Whether focus was last moved with Tab or with the mouse. `:focus-visible`
    // looks made for this but isn't: it turns true the instant any key goes
    // down, including the Enter being asked about.
    let tabbing = false;
    const onPointer = () => {
      tabbing = false;
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab") tabbing = true;
      if (!isTopmost()) return;

      if (event.key === "Escape") {
        // Spoken for: Escape on a screen with nothing open means "go back", and
        // this one only meant "close".
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key === "Enter") {
        const confirm = onConfirmRef.current;
        // Holding the key down must not save the same thing twice.
        if (!confirm || event.repeat) return;
        if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;

        const target = event.target as HTMLElement | null;
        const tag = target?.tagName;
        if (tag === "TEXTAREA" || target?.isContentEditable) return;
        // A button that was merely clicked keeps focus, but Enter after a click
        // means "done", not "press that chip again".
        if ((tag === "BUTTON" || tag === "A") && tabbing) return;

        event.preventDefault();
        confirm();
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
    window.addEventListener("pointerdown", onPointer, true);

    return () => {
      const index = stack.lastIndexOf(token);
      if (index !== -1) stack.splice(index, 1);
      // Only hand scrolling back once the last sheet has gone.
      if (stack.length === 0) document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer, true);
      // Send focus back where it came from, so closing a sheet doesn't dump
      // the user at the top of the document. When that's inside another sheet,
      // go to the sheet rather than the chip that opened this one — otherwise
      // the next Enter reopens the picker instead of saving the form.
      const parent = previouslyFocused?.closest<HTMLElement>('[role="dialog"]');
      (parent ?? previouslyFocused)?.focus?.({ preventScroll: true });
    };
  }, [open]);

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
          "relative flex max-h-[92vh] w-full max-w-lg animate-sheet-up flex-col outline-none",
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
