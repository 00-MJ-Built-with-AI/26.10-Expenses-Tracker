"use client";

import { Children, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/cn";

/** Never drag a column narrower than something can still be read in. */
const MIN = 220;

const remember = (name: string, value: string | number) => {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
};

/**
 * Columns with edges you can drag, remembered separately for each screen.
 * Double-click an edge to reset. Below `from` there isn't room to share out, so
 * they fall back to two equal columns, then one.
 */
export function Columns({
  id,
  widths: initial,
  defaults,
  from = "xl",
  children,
}: {
  id: string;
  widths: number[];
  defaults: number[];
  from?: "lg" | "xl";
  children: ReactNode;
}) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [saved, setWidths] = useState(initial);
  const items = Children.toArray(children);
  // An empty section isn't rendered, and takes its width with it.
  const widths = items.length === saved.length ? saved : items.map(() => 1);

  const drag = useRef<{ index: number; x: number; a: number; b: number; perFr: number } | null>(null);

  const measure = (index: number, x: number) => {
    const cells = box.current!.children;
    const a = (cells[index] as HTMLElement).offsetWidth;
    const b = (cells[index + 1] as HTMLElement).offsetWidth;
    return { index, x, a, b, perFr: (widths[index] + widths[index + 1]) / (a + b) };
  };

  const apply = (start: NonNullable<typeof drag.current>, dx: number, save: boolean) => {
    const shift = document.documentElement.dir === "rtl" ? -dx : dx;
    const total = start.a + start.b;
    const a = Math.min(total - MIN, Math.max(MIN, start.a + shift));
    const next = [...widths];
    next[start.index] = +(a * start.perFr).toFixed(4);
    next[start.index + 1] = +((total - a) * start.perFr).toFixed(4);
    setWidths(next);
    if (save) remember(`cols_${id}`, next.join("_"));
  };

  return (
    <div
      ref={box}
      style={{ "--cols": widths.map((n) => `minmax(0, ${n}fr)`).join(" ") } as CSSProperties}
      className={cn(
        "grid items-start gap-6",
        from === "lg"
          ? "lg:[grid-template-columns:var(--cols)]"
          : items.length > 1 && "lg:grid-cols-2 xl:[grid-template-columns:var(--cols)]",
      )}
    >
      {items.map((child, index) => (
        <div key={index} className="relative self-stretch">
          {child}
          {index < items.length - 1 && items.length === saved.length && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={t.settings.resizeColumns}
              title={t.settings.resizeColumns}
              tabIndex={0}
              onPointerDown={(event) => {
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = measure(index, event.clientX);
              }}
              onPointerMove={(event) => {
                if (drag.current) apply(drag.current, event.clientX - drag.current.x, false);
              }}
              onPointerUp={(event) => {
                if (!drag.current) return;
                apply(drag.current, event.clientX - drag.current.x, true);
                drag.current = null;
              }}
              onDoubleClick={() => {
                setWidths(defaults);
                remember(`cols_${id}`, defaults.join("_"));
              }}
              onKeyDown={(event) => {
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                event.preventDefault();
                apply(measure(index, 0), event.key === "ArrowRight" ? 24 : -24, true);
              }}
              className={cn(
                "group absolute inset-y-0 -end-6 z-10 hidden w-6 cursor-col-resize touch-none justify-center outline-none",
                from === "lg" ? "lg:flex" : "xl:flex",
              )}
            >
              {/* Faint but always there: an edge you can't see is one you never drag. */}
              <span className="w-px bg-line transition-all group-hover:w-1 group-hover:rounded-full group-hover:bg-accent/60 group-focus-visible:w-1 group-focus-visible:bg-accent group-active:w-1 group-active:bg-accent" />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Cards side by side, with a control for how many. Everything inside marked
 * `card-columns` follows it.
 */
export function CardColumns({
  id,
  count: initial,
  toolbar,
  children,
}: {
  id: string;
  count: number;
  /** Sits on the same line as the control. */
  toolbar: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const [count, setCount] = useState(initial);

  return (
    <div className="flex flex-col gap-4" style={{ "--cards": count } as CSSProperties}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {toolbar}
        <div role="group" aria-label={t.settings.columns} className="hidden items-center gap-1 rounded-lg bg-surface2 p-0.5 text-xs lg:flex">
          <span className="px-2 text-muted">{t.settings.columns}</span>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={n === count}
              onClick={() => {
                setCount(n);
                remember(`cards_${id}`, n);
              }}
              className={cn(
                "tnum size-7 rounded-md font-medium transition",
                n === count ? "bg-accent text-white" : "text-muted hover:text-ink",
              )}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      {children}
    </div>
  );
}
