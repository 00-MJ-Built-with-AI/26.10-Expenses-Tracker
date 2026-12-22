"use client";

import type { ReactNode } from "react";
import { FlaskConical, ShoppingBasket, ShoppingCart, X, type LucideIcon } from "lucide-react";

import { DateField } from "@/components/ui/date-field";
import { MoneyStepper } from "@/components/ui/money-stepper";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/cn";
import { daysBetween, max, type PlainDate } from "@/lib/dates";
import { toMinor } from "@/lib/money";
import { INSTALLMENT_CHOICES, type Purchase, type WhatIf } from "@/lib/overview-prefs";

/** The frame the three questions share: what it asks, what you type, what it answers. */
function Panel({
  icon: Icon,
  title,
  hint,
  active,
  onClear,
  inputs,
  children,
}: {
  icon: LucideIcon;
  title: string;
  hint: string;
  active: boolean;
  onClear: () => void;
  inputs: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <section className={cn("card flex flex-col gap-3 px-4 py-3", active && "ring-1 ring-accent")}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <Icon className="size-4 shrink-0 text-accent" />
            {title}
          </h2>
          <p className="text-xs text-muted">{hint}</p>
        </div>
        {active && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-surface2 px-2 py-1 text-xs text-muted transition hover:text-ink"
          >
            <X className="size-3.5" />
            {t.overview.clearTest}
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-x-3 gap-y-3">{inputs}</div>
      <div aria-live="polite" className="text-sm text-muted">{children}</div>
    </section>
  );
}

function Suggest({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-md bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent transition hover:brightness-125"
    >
      {children}
    </button>
  );
}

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
  withoutRunsOutOn,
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
  withoutRunsOutOn: PlainDate | null;
}) {
  const { t, money, date: formatDate } = useI18n();
  const testing = value.amount > 0;

  return (
    <Panel
      icon={FlaskConical}
      title={t.overview.whatIf}
      hint={t.overview.whatIfHint}
      active={testing}
      onClear={() => onChange({ ...value, amount: 0 })}
      inputs={
        <>
          <MoneyStepper
            id="what-if-amount"
            label={t.overview.whatIfAmount}
            value={value.amount}
            step={100}
            onChange={(amount) => onChange({ ...value, amount })}
          />
          <div>
            <label className="label" htmlFor="what-if-day">{t.overview.whatIfDay}</label>
            <select
              id="what-if-day"
              value={value.day}
              onChange={(event) => onChange({ ...value, day: Number(event.target.value) })}
              className="field w-16 px-2 py-2"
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
              className="field w-36 px-2 py-2"
            >
              {payDates.map((date) => (
                <option key={date} value={date}>{formatDate(date, "medium")}</option>
              ))}
            </select>
          </div>
        </>
      }
    >
      <p className="flex flex-wrap items-center gap-x-1.5">
        {needed > 0 ? (
          <>
            {t.overview.need(range)}
            <b className="tnum text-base text-ink">{money(needed)}</b>
            {t.overview.aMonth}
            {needed !== value.amount && (
              <Suggest onClick={() => onChange({ ...value, amount: needed })}>{t.overview.useNeeded}</Suggest>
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
            {runsOutOn ? (
              <>{t.overview.lastsUntil} <b className="tnum text-ink">{formatDate(runsOutOn, "medium")}</b></>
            ) : (
              <b className="text-income">{t.overview.lastsAll}</b>
            )}
            {withoutRunsOutOn && <> · {t.overview.without(formatDate(withoutRunsOutOn, "medium"))}</>}
          </p>
        )
      )}
    </Panel>
  );
}

/** "Can I afford this?" — a price, how you'd pay it, and a straight answer. */
export function PurchasePanel({
  value,
  onChange,
  today,
  runsOutOn,
  withoutRunsOutOn,
  lowest,
}: {
  value: Purchase;
  onChange: (next: Purchase) => void;
  today: PlainDate;
  /** Having bought it, and not having bought it. Null = never, in four years. */
  runsOutOn: PlainDate | null;
  withoutRunsOutOn: PlainDate | null;
  /** The tightest day, having bought it. */
  lowest: { balance: number; date: PlainDate };
}) {
  const { t, money, date: formatDate } = useI18n();
  const testing = value.price > 0;
  const day = (date: PlainDate) => formatDate(date, "medium");

  const answer = () => {
    if (!testing) return <p>{t.overview.buyIdle}</p>;
    if (runsOutOn === null) {
      return (
        <p>
          <b className="text-income">{t.overview.buyYes}</b> {t.overview.buyYesBody(money(lowest.balance), day(lowest.date))}
        </p>
      );
    }
    if (withoutRunsOutOn === null) {
      return (
        <p>
          <b className="text-expense">{t.overview.buyNo}</b> {t.overview.buyNoBody(day(runsOutOn))}
        </p>
      );
    }
    const sooner = daysBetween(runsOutOn, withoutRunsOutOn);
    return sooner === 0 ? (
      <p>{t.overview.buySame(day(runsOutOn))}</p>
    ) : (
      <p>
        <b className="text-expense">{t.overview.buySooner(sooner)}</b>{" "}
        {t.overview.buySoonerBody(day(runsOutOn), day(withoutRunsOutOn))}
      </p>
    );
  };

  return (
    <Panel
      icon={ShoppingCart}
      title={t.overview.buy}
      hint={t.overview.buyHint}
      active={testing}
      onClear={() => onChange({ ...value, price: 0 })}
      inputs={
        <>
          <MoneyStepper
            id="buy-price"
            label={t.overview.buyPrice}
            value={value.price}
            onChange={(price) => onChange({ ...value, price })}
          />
          <div>
            <label className="label" htmlFor="buy-parts">{t.overview.buyHow}</label>
            <select
              id="buy-parts"
              value={value.parts}
              onChange={(event) => onChange({ ...value, parts: Number(event.target.value) })}
              className="field w-32 px-2 py-2"
            >
              {INSTALLMENT_CHOICES.map((n) => (
                <option key={n} value={n}>{n === 1 ? t.overview.buyCash : t.overview.months(n)}</option>
              ))}
            </select>
          </div>
          <div className="w-36">
            <span className="label">{value.parts === 1 ? t.overview.buyOn : t.overview.whatIfFirst}</span>
            <DateField
              variant="field"
              brief
              className="px-2 py-2"
              label={value.parts === 1 ? t.overview.buyOn : t.overview.whatIfFirst}
              value={max(value.first ?? today, today)}
              onChange={(first) => onChange({ ...value, first })}
            />
          </div>
        </>
      }
    >
      {testing && value.parts > 1 && (
        <p>
          <b className="tnum text-ink">{money(Math.round(value.price / value.parts))}</b> {t.overview.aMonth}
        </p>
      )}
      {answer()}
    </Panel>
  );
}

/** Groceries, fuel, eating out: real money the plans know nothing about. */
export function EverydayPanel({
  value,
  onChange,
  average,
  runsOutOn,
  withoutRunsOutOn,
  failed,
}: {
  value: number;
  onChange: (next: number) => void;
  /** What recent months really cost, once there's enough to say. */
  average: { amount: number; months: number } | null;
  runsOutOn: PlainDate | null;
  /** The same, if day-to-day spending cost nothing. */
  withoutRunsOutOn: PlainDate | null;
  failed: boolean;
}) {
  const { t, money, currency, date: formatDate } = useI18n();
  const unit = toMinor(1, currency);

  return (
    <Panel
      icon={ShoppingBasket}
      title={t.overview.everyday}
      hint={t.overview.everydayHint}
      active={false}
      onClear={() => onChange(0)}
      inputs={
        <>
          <MoneyStepper id="everyday" label={t.overview.whatIfAmount} value={value} step={50} onChange={onChange} />
          {value > 0 && (
            <span className="tnum pb-2.5 text-sm text-muted">{t.overview.aDay(money(Math.round((value * 12) / 365 / unit) * unit))}</span>
          )}
        </>
      }
    >
      {failed && <p className="text-expense">{t.overview.notSaved}</p>}
      {average ? (
        <p className="flex flex-wrap items-center gap-x-1.5">
          {t.overview.average(average.months)}
          <b className="tnum text-ink">{money(average.amount)}</b>
          {average.amount !== value && <Suggest onClick={() => onChange(average.amount)}>{t.overview.use}</Suggest>}
        </p>
      ) : (
        <p>{t.overview.noAverage}</p>
      )}
      {value > 0 && runsOutOn && runsOutOn !== withoutRunsOutOn && (
        <p>
          {t.overview.everydayRunsOut} <b className="tnum text-ink">{formatDate(runsOutOn, "medium")}</b>
          {withoutRunsOutOn && <> · {t.overview.without(formatDate(withoutRunsOutOn, "medium"))}</>}
        </p>
      )}
    </Panel>
  );
}
