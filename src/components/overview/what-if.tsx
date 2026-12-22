"use client";

import { useState } from "react";
import { FlaskConical, Minus, Plus, X } from "lucide-react";

import { useI18n } from "@/lib/i18n/provider";
import { parseAmount, toMajor, toMinor } from "@/lib/money";
import { cn } from "@/lib/cn";
import type { PlainDate } from "@/lib/dates";
import type { WhatIf } from "@/lib/overview-prefs";

/** How much one press of − or + changes the amount, in whole units. */
const STEP = 100;

/**
 * Try out a monthly income: how much would be enough, and how long would a
 * given amount last. Everything below on the screen follows it.
 */
export function WhatIfPanel({
  value,
  onChange,
  payDates,
  first,
  range,
  needed,
  runsOutOn,
  shortOn,
  realRunsOutOn,
}: {
  value: WhatIf;
  onChange: (next: WhatIf) => void;
  /** Every day a payment could land. */
  payDates: PlainDate[];
  /** The one it starts on. */
  first: PlainDate;
  range: number;
  /** Least a month that keeps the balance above zero for the months shown. */
  needed: number;
  /** With the test income: the day it still runs out, looking as far as possible. */
  runsOutOn: PlainDate | null;
  /** A day that goes under before the first payment arrives. */
  shortOn: PlainDate | null;
  realRunsOutOn: PlainDate | null;
}) {
  const { t, money, currency, date: formatDate } = useI18n();
  const asText = (minor: number) => (minor > 0 ? String(toMajor(minor, currency)) : "");
  const [text, setText] = useState(asText(value.amount));
  const testing = value.amount > 0;

  const set = (amount: number) => {
    const next = Math.max(0, amount);
    setText(asText(next));
    onChange({ ...value, amount: next });
  };
  const step = (by: number) => set(value.amount + by * toMinor(STEP, currency));
  const day = (date: PlainDate) => <b className="tnum text-ink">{formatDate(date, "medium")}</b>;

  return (
    <section className={cn("card flex flex-wrap items-end gap-x-6 gap-y-3 px-4 py-3", testing && "ring-1 ring-accent")}>
      <div className="min-w-56">
        <h2 className="flex items-center gap-2 font-semibold">
          <FlaskConical className="size-4 text-accent" />
          {t.overview.whatIf}
        </h2>
        <p className="text-xs text-muted">{t.overview.whatIfHint}</p>
      </div>

      <div>
        <label className="label" htmlFor="what-if-amount">{t.overview.whatIfAmount}</label>
        <div className="flex items-center gap-1">
          <StepButton label={t.overview.less} disabled={!testing} onClick={() => step(-1)}>
            <Minus className="size-4" />
          </StepButton>
          <input
            id="what-if-amount"
            value={text}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            onChange={(event) => {
              setText(event.target.value);
              onChange({ ...value, amount: Math.max(0, parseAmount(event.target.value, currency) ?? 0) });
            }}
            onKeyDown={(event) => {
              if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
              event.preventDefault();
              step(event.key === "ArrowUp" ? 1 : -1);
            }}
            className="field tnum w-28 py-2 text-center text-base font-semibold"
          />
          <StepButton label={t.overview.more} onClick={() => step(1)}>
            <Plus className="size-4" />
          </StepButton>
        </div>
      </div>

      <div>
        <label className="label" htmlFor="what-if-day">{t.overview.whatIfDay}</label>
        <select
          id="what-if-day"
          value={value.day}
          onChange={(event) => onChange({ ...value, day: Number(event.target.value) })}
          className="field w-20 py-2"
        >
          {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="label" htmlFor="what-if-first">{t.overview.whatIfFirst}</label>
        <select
          id="what-if-first"
          value={first}
          onChange={(event) => onChange({ ...value, first: event.target.value.slice(0, 7) })}
          className="field w-40 py-2"
        >
          {payDates.map((date) => (
            <option key={date} value={date}>{formatDate(date, "medium")}</option>
          ))}
        </select>
      </div>

      <div aria-live="polite" className="min-w-64 flex-1 text-sm text-muted">
        <p className="flex flex-wrap items-center gap-x-1.5">
          {needed > 0 ? (
            <>
              {t.overview.need(range)}
              <b className="tnum text-base text-ink">{money(needed)}</b>
              {t.overview.aMonth}
              {needed !== value.amount && (
                <button
                  type="button"
                  onClick={() => set(needed)}
                  className="rounded-md bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent transition hover:brightness-125"
                >
                  {t.overview.useNeeded}
                </button>
              )}
            </>
          ) : (
            !shortOn && t.overview.alreadyEnough(range)
          )}
        </p>
        {shortOn ? (
          <p className="text-expense">{t.overview.shortFirst(formatDate(shortOn, "medium"))}</p>
        ) : (
          testing && (
            <p>
              {runsOutOn ? <>{t.overview.lastsUntil} {day(runsOutOn)}</> : <b className="text-income">{t.overview.lastsAll}</b>}
              {realRunsOutOn && <> · {t.overview.without(formatDate(realRunsOutOn, "medium"))}</>}
            </p>
          )
        )}
      </div>

      {testing && (
        <button type="button" onClick={() => set(0)} className="btn-ghost px-3 py-2 text-sm">
          <X className="size-4" />
          {t.overview.clearTest}
        </button>
      )}
    </section>
  );
}

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="rounded-lg bg-surface2 p-2.5 text-muted transition hover:text-ink disabled:opacity-40"
    >
      {children}
    </button>
  );
}
