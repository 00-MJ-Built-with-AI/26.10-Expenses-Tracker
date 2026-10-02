"use client";

import { useState } from "react";
import { DayPicker } from "react-day-picker";
import { ar, enUS } from "react-day-picker/locale";
import { CalendarDays } from "lucide-react";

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
  variant = "chip",
  label,
  className,
}: {
  value: PlainDate;
  onChange: (next: PlainDate) => void;
  /** `chip` sits in a row of pickers; `field` fills a form row. */
  variant?: "chip" | "field";
  label?: string;
  className?: string;
}) {
  const { t, locale, dir, date: formatDate } = useI18n();
  const [open, setOpen] = useState(false);

  const offset = relativeDays(value, today());
  const friendly =
    offset === 0
      ? t.common.today
      : offset === -1
        ? t.common.yesterday
        : offset === 1
          ? t.common.tomorrow
          : null;

  const triggerLabel =
    variant === "chip"
      ? (friendly ?? formatDate(value, "short"))
      : `${formatDate(value, "medium")}${friendly ? ` · ${friendly}` : ""}`;

  const choose = (next: PlainDate) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label ?? t.common.date}
        className={cn(
          variant === "chip"
            ? cn("chip", offset === 0 ? "border-dashed text-muted" : "chip-active")
            : "field flex items-center gap-2 text-start",
          className,
        )}
      >
        <CalendarDays className={variant === "chip" ? "size-3.5" : "size-4 text-muted"} />
        <span className={variant === "field" ? "flex-1" : undefined}>{triggerLabel}</span>
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title={label ?? t.common.date}>
        <div className="flex flex-col items-center gap-4 p-4">
          <DayPicker
            mode="single"
            required
            selected={toDate(value)}
            onSelect={(picked) => picked && choose(fromDate(picked))}
            defaultMonth={toDate(value)}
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
