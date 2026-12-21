"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Search, X } from "lucide-react";
import { Sheet } from "./sheet";
import { IconBadge } from "./icon";
import { normalise } from "@/lib/search";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/cn";

export type Option = {
  id: string;
  label: string;
  icon?: string | null;
  color?: string | null;
  /** Optional heading this option sits under, e.g. its parent category. */
  group?: string | null;
  hint?: string | null;
};

/** Below this, a search box is more clutter than help. */
const SEARCH_THRESHOLD = 7;

/**
 * A full-height list picker. Deliberately a separate sheet rather than a native
 * <select>: the lists here are long, grouped, and want icons and colours.
 *
 * Once a list runs past a handful of entries it gets a search box — with 37
 * categories across a dozen groups, scrolling to find "Pharmacy" was slower
 * than typing it.
 */
export function OptionPicker({
  open,
  onClose,
  title,
  options,
  selectedId,
  onSelect,
  allowNone,
  noneLabel = "None",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  options: Option[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  allowNone?: boolean;
  noneLabel?: string;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const searchable = options.length > SEARCH_THRESHOLD;

  // Clear the box each time the picker opens; last time's query is never what
  // you want now. Done during render rather than in an effect — React's own
  // "adjust state when a prop changes" pattern — because an effect would render
  // the stale query once before wiping it.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setQuery("");
  }

  // Focus, though, is a real DOM side effect. On a desktop the field takes it,
  // so the picker is open-type-Enter without touching the mouse. On a phone it
  // must not, or the on-screen keyboard swallows the list as it appears.
  useEffect(() => {
    if (!open || !searchable) return;
    if (typeof window === "undefined" || !window.matchMedia("(pointer: fine)").matches) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open, searchable]);

  const matches = useMemo(() => {
    const needle = normalise(query);
    if (!needle) return options;
    const terms = needle.split(/\s+/);
    return options.filter((option) => {
      const haystack = normalise([option.label, option.group, option.hint].filter(Boolean).join(" "));
      return terms.every((term) => haystack.includes(term));
    });
  }, [options, query]);

  const choose = (id: string | null) => {
    onSelect(id);
    onClose();
  };

  const groups = matches.reduce<Map<string, Option[]>>((acc, option) => {
    const key = option.group ?? "";
    if (!acc.has(key)) acc.set(key, []);
    acc.get(key)!.push(option);
    return acc;
  }, new Map());

  const filtering = query.trim().length > 0;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      className="h-[80vh] md:h-[70vh]"
      // Enter takes the top match, so a long list is: type three letters, Enter.
      onConfirm={matches.length > 0 ? () => choose(matches[0].id) : undefined}
    >
      {searchable && (
        <div className="sticky top-0 z-10 border-b border-line bg-surface px-3 py-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                // Enter is handled by the sheet; Escape clears the box first
                // and only closes the picker once it's already empty.
                if (event.key === "Escape" && query) {
                  event.stopPropagation();
                  setQuery("");
                }
              }}
              // Not type="search": browsers draw their own clear button for
              // that, which sat next to ours and showed two crosses.
              type="text"
              inputMode="search"
              placeholder={t.common.search}
              aria-label={t.common.search}
              className="field ps-9 pe-9"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
                aria-label={t.common.cancel}
                className="absolute end-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted transition hover:bg-surface2 hover:text-ink"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="p-2">
        {allowNone && !filtering && (
          <Row label={noneLabel} selected={selectedId === null} onClick={() => choose(null)} muted />
        )}

        {[...groups.entries()].map(([group, items]) => (
          <div key={group}>
            {group && (
              <div className="px-3 pb-1 pt-4 text-xs font-medium uppercase tracking-wide text-muted">
                {group}
              </div>
            )}
            {items.map((option) => (
              <Row
                key={option.id}
                label={option.label}
                hint={option.hint}
                icon={option.icon}
                color={option.color}
                selected={option.id === selectedId}
                onClick={() => choose(option.id)}
              />
            ))}
          </div>
        ))}

        {matches.length === 0 && (
          <p className="px-3 py-8 text-center text-sm text-muted">
            {filtering ? t.common.noMatches : t.common.nothingYet}
          </p>
        )}
      </div>
    </Sheet>
  );
}

function Row({
  label,
  hint,
  icon,
  color,
  selected,
  onClick,
  muted,
}: {
  label: string;
  hint?: string | null;
  icon?: string | null;
  color?: string | null;
  selected: boolean;
  onClick: () => void;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start transition",
        selected ? "bg-accent-soft" : "active:bg-surface2 hover:bg-surface2/60",
      )}
    >
      {icon !== undefined && !muted && <IconBadge name={icon} color={color} size="sm" />}
      <span className={cn("min-w-0 flex-1 truncate", muted && "text-muted")}>
        {label}
        {hint && <span className="ms-2 text-xs text-muted">{hint}</span>}
      </span>
      {selected && <Check className="size-5 shrink-0 text-accent" />}
    </button>
  );
}
