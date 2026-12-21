"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Search } from "lucide-react";

import { Icon } from "./icon";
import { normalise } from "@/lib/search";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/cn";

export type TagOption = { id: string; label: string; icon?: string; color: string };

const WIDTH = 248;

/**
 * A tag you can change where it stands: click it, click the new one, done.
 *
 * Drawn on the page body so a card's edge can't cut it off, and placed above
 * the tag instead of below when there isn't room underneath.
 */
export function TagMenu({
  label,
  options,
  value,
  onPick,
  clearable,
  footer,
  className,
  children,
}: {
  label: string;
  options: TagOption[];
  value: string | null;
  onPick: (id: string | null) => void;
  /** Choosing the current one again takes the tag off. */
  clearable?: boolean;
  /** Below the choices — how far the change should reach. */
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);

  const searchable = options.length > 8;
  const needle = normalise(query);
  const shown = needle ? options.filter((option) => normalise(option.label).includes(needle)) : options;

  useLayoutEffect(() => {
    if (!open || !trigger.current || !panel.current) return;
    const at = trigger.current.getBoundingClientRect();
    const height = panel.current.offsetHeight;
    const rtl = document.documentElement.dir === "rtl";
    const left = rtl ? at.right - WIDTH : at.left;
    const below = at.bottom + 6;
    setPlace({
      left: Math.max(8, Math.min(window.innerWidth - WIDTH - 8, left)),
      top: below + height > window.innerHeight - 8 ? Math.max(8, at.top - height - 6) : below,
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !trigger.current?.contains(target)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
      trigger.current?.focus();
    };
    // The page moving out from under a fixed menu would leave it pointing at
    // the wrong row. Scrolling inside the menu itself is fine.
    const onScroll = (event: Event) => {
      if (!panel.current?.contains(event.target as Node)) close();
    };
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const pick = (id: string) => {
    setOpen(false);
    if (id !== value) onPick(id);
    else if (clearable) onPick(null);
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => {
          setQuery("");
          setPlace(null);
          setOpen((was) => !was);
        }}
        className={className}
      >
        {children}
      </button>

      {open &&
        createPortal(
          <div
            ref={panel}
            role="menu"
            aria-label={label}
            style={{ width: WIDTH, left: place?.left ?? 0, top: place?.top ?? 0, visibility: place ? "visible" : "hidden" }}
            className="fixed z-[60] rounded-xl border border-line bg-surface p-1.5 shadow-2xl"
          >
            {searchable && (
              <div className="relative mb-1">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
                <input
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && shown.length > 0) {
                      event.preventDefault();
                      pick(shown[0].id);
                    }
                  }}
                  placeholder={t.common.search}
                  aria-label={t.common.search}
                  className="w-full rounded-lg bg-surface2 py-1.5 pe-2 ps-8 text-sm outline-none"
                />
              </div>
            )}
            <div className="max-h-72 overflow-y-auto">
              {shown.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={option.id === value}
                  onClick={() => pick(option.id)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm transition hover:bg-surface2",
                    option.id === value && "bg-accent-soft",
                  )}
                >
                  {option.icon ? (
                    <span style={{ color: option.color }}>
                      <Icon name={option.icon} className="size-4" />
                    </span>
                  ) : (
                    <span className="mx-1 size-2 rounded-full" style={{ backgroundColor: option.color }} />
                  )}
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {option.id === value && <Check className="size-4 text-accent" />}
                </button>
              ))}
              {shown.length === 0 && <p className="px-2 py-3 text-center text-xs text-muted">{t.common.noMatches}</p>}
            </div>
            {footer && <div className="mt-1 border-t border-line pt-1.5">{footer}</div>}
          </div>,
          document.body,
        )}
    </>
  );
}
