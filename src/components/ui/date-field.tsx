"use client";

import { useState } from "react";
import { DayPicker } from "react-day-picker";
import { ar, enUS } from "react-day-picker/locale";
import { CalendarDays, X } from "lucide-react";

import { Sheet } from "./sheet";
import { useI18n } from "@/lib/i18n/provider";
import { addDays, fromDate, relativeDays, toDate, today, type PlainDate } from "@/lib/dates";
import { cn } from "@/lib/cn";

/**
 * Date entry, everywhere.
 *
 * A real calendar rather than `<input type="date">`: the native control renders
 * differently in every browser, can't be styled to match a dark theme, and on
 * desktop needs a fiddly click on a tiny icon before it opens anything.
 *
 * Tapping the trigger opens the calendar straight away — no second click — and
 * Today / Yesterday are one tap because that's the overwhelming majority of
 * entries.
 */
export function DateField({
  value,
  onChange,
  onClear,
  variant = "chip",
  label,
  placeholder,
  brief = false,
  className,
}: {
  /** Null means no date is set — the trigger then shows `placeholder`. */
  value: PlainDate | null;
  onChange: (next: PlainDate) => void;
  /** Supplying this adds a button to put the date back to "not set". */
  onClear?: () => void;
  /**
   * `chip` sits in a row of pickers, `field` fills a form row, and `inline`
   * renders as bare text for a date shown inside a sentence — tapping the date
   * you can already see is the fastest way to change it.
   */
  variant?: "chip" | "field" | "inline";
  label?: string;
  /** Shown in place of a date when `value` is null. */
  placeholder?: string;
  /** In a narrow `field`: "Today" on its own instead of beside the date. */
  brief?: boolean;
  className?: string;
}) {
  const { t, locale, dir, date: formatDate } = useI18n();
  const [open, setOpen] = useState(false);

  // An unset date still has to open the calendar somewhere sensible.
  const anchor = value ?? today();
  const offset = relativeDays(anchor, today());
  const friendly =
    offset === 0
      ? t.common.today
      : offset === -1
        ? t.common.yesterday
        : offset === 1
          ? t.common.tomorrow
          : null;

  const triggerLabel =
    value === null
      ? (placeholder ?? t.common.date)
      : variant === "field"
        ? brief
          ? (friendly ?? formatDate(value, "medium"))
          : `${formatDate(value, "medium")}${friendly ? ` · ${friendly}` : ""}`
        : (friendly ?? formatDate(value, "short"));

  const choose = (next: PlainDate) => {
    onChange(next);
    setOpen(false);
  };

  const unset = value === null;

  return (
    <>
      <span className={cn(variant === "inline" ? "inline-flex items-center" : "contents")}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={label ?? t.common.date}
          className={cn(
            variant === "chip"
              ? cn("chip", unset || offset === 0 ? "border-dashed text-muted" : "chip-active")
              : variant === "inline"
                ? cn(
                    "-mx-0.5 inline-flex items-center gap-1 whitespace-nowrap rounded px-0.5 underline decoration-dotted underline-offset-2 transition hover:bg-surface2 hover:text-ink",
                    unset && "text-muted",
                  )
                : cn("field flex items-center gap-2 text-start", unset && "text-muted"),
            className,
          )}
        >
          {variant !== "inline" && (
            <CalendarDays className={variant === "chip" ? "size-3.5" : "size-4 text-muted"} />
          )}
          <span className={variant === "field" ? "min-w-0 flex-1 truncate" : undefined}>{triggerLabel}</span>
        </button>

        {onClear && !unset && (
          <button
            type="button"
            onClick={onClear}
            aria-label={t.common.none}
            className="ms-1 rounded-md p-1 text-muted transition hover:bg-surface2 hover:text-ink"
          >
            <X className="size-3.5" />
          </button>
        )}
      </span>

      <Sheet open={open} onClose={() => setOpen(false)} title={label ?? t.common.date}>
        <div className="flex flex-col items-center gap-4 p-4">
          <DayPicker
            mode="single"
            required
            selected={value ? toDate(value) : undefined}
            onSelect={(picked) => picked && choose(fromDate(picked))}
            defaultMonth={toDate(anchor)}
            locale={locale === "ar" ? ar : enUS}
            dir={dir}
            showOutsideDays
            captionLayout="dropdown"
            startMonth={new Date(new Date().getFullYear() - 10, 0)}
            endMonth={new Date(new Date().getFullYear() + 10, 11)}
          />

          <div className="flex w-full flex-wrap justify-center gap-2 border-t border-line pt-4">
            <button type="button" onClick={() => choose(today())} className="chip">
              {t.common.today}
            </button>
            <button
              type="button"
              onClick={() => choose(addDays(today(), -1))}
              className="chip"
            >
              {t.common.yesterday}
            </button>
            <button
              type="button"
              onClick={() => choose(addDays(today(), 1))}
              className="chip"
            >
              {t.common.tomorrow}
            </button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
