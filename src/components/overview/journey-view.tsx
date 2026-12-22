"use client";

import { useDeferredValue, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Infinity as Forever, ChevronDown, ChevronsDownUp, ChevronsUpDown, HandCoins, ShoppingBasket } from "lucide-react";

import { updateWorkspace } from "@/app/actions/settings";
import { CardColumns } from "@/components/ui/columns";
import { JourneyChart } from "./journey-chart";
import { MonthStrip } from "./month-strip";
import { EverydayPanel, PurchasePanel, WhatIfPanel } from "./what-if";
import { useI18n } from "@/lib/i18n/provider";
import { displayName } from "@/lib/display";
import { addDays, type PlainDate } from "@/lib/dates";
import { toMinor } from "@/lib/money";
import { cn } from "@/lib/cn";
import {
  buildJourney, lastDay, MAX_MONTHS, monthlyDates, neededPerPayment, purchaseMovements,
  type JourneyBase, type JourneyEvent, type JourneyMonth, type Movement,
} from "@/lib/journey-walk";
import {
  CLOSED_COOKIE, formatClosed, formatPurchase, formatWhatIf, PURCHASE_COOKIE, RANGES, WHAT_IF_COOKIE,
  type Purchase, type WhatIf,
} from "@/lib/overview-prefs";

/** The whole road ahead: a line to see its shape, and each month to see why. */
export function JourneyView({
  base,
  initialRange,
  initialClosed,
  initialWhatIf,
  initialPurchase,
  average,
  cards,
}: {
  base: JourneyBase;
  initialRange: number;
  initialClosed: PlainDate[];
  initialWhatIf: WhatIf;
  initialPurchase: Purchase;
  /** What day-to-day spending has really cost lately, if that can be told. */
  average: { amount: number; months: number } | null;
  cards: number;
}) {
  const { t, money, currency, date: formatDate } = useI18n();
  const [range, setRange] = useState(initialRange);
  const [selected, setSelected] = useState<PlainDate | null>(null);
  const [closed, setClosed] = useState(() => new Set(initialClosed));
  const [whatIf, setWhatIf] = useState(initialWhatIf);
  const [buy, setBuy] = useState(initialPurchase);
  const [everyday, setEveryday] = useState(base.everyday);
  const [notSaved, setNotSaved] = useState(false);
  const saving = useRef(0);
  // Typing stays instant; four years of months catch up a moment later.
  const trying = useDeferredValue(whatIf);
  const buying = useDeferredValue(buy);
  const spending = useDeferredValue(everyday);

  const test = useMemo(() => {
    const now = { ...base, everyday: spending };
    const farEnd = lastDay(base.today, base.monthStartDay, MAX_MONTHS);
    const far = (extra: Movement[], from = now) => buildJourney(from, MAX_MONTHS, extra);
    const purchase = purchaseMovements(
      { price: buying.price, parts: buying.parts, first: buying.first ?? base.today }, base.today, t.overview.buyTitle,
    );
    const noIncome = far(purchase);

    const payDates = monthlyDates(trying.day, base.today, farEnd);
    const first =
      payDates.find((date) => trying.first !== null && date.slice(0, 7) >= trying.first) ??
      // Nothing chosen: the last payment that still arrives in time.
      payDates.filter((date) => noIncome.runsOutOn !== null && date <= noIncome.runsOutOn).at(-1) ??
      payDates[0];
    const paid = payDates.filter((date) => date >= first);
    const income: Movement[] =
      trying.amount > 0
        ? paid.map((due) => ({
            key: `test:${due}`, due, kind: "test", title: t.overview.whatIfTitle, titleAr: null,
            amount: trying.amount, account: null, area: null, href: "",
          }))
        : [];
    const { amount, shortOn } = neededPerPayment(buildJourney(now, range, purchase).points, paid);
    // A whole number is what anyone would ask for.
    const unit = toMinor(1, currency);
    const extra = [...income, ...purchase];
    const all = far(extra);
    return {
      payDates,
      first,
      shortOn,
      needed: Math.ceil(amount / unit) * unit,
      journey: buildJourney(now, range, extra),
      /** The line without anything being tried, to compare with. */
      plain: extra.length ? buildJourney(now, range).points : undefined,
      all,
      noIncome: noIncome.runsOutOn,
      noPurchase: purchase.length ? far(income).runsOutOn : all.runsOutOn,
      noEveryday: spending ? far(extra, { ...base, everyday: 0 }).runsOutOn : all.runsOutOn,
    };
  }, [base, range, trying, buying, spending, t, currency]);

  const { journey } = test;
  const { undated } = journey;

  const changeWhatIf = (next: WhatIf) => {
    setWhatIf(next);
    // Gone when the browser closes: a test shouldn't greet you next week.
    document.cookie = `${WHAT_IF_COOKIE}=${formatWhatIf(next)}; path=/; samesite=lax`;
  };

  const changeBuy = (next: Purchase) => {
    setBuy(next);
    document.cookie = `${PURCHASE_COOKIE}=${formatPurchase(next)}; path=/; samesite=lax`;
  };
  // Unlike the two tests this one is kept: Home and Reports count it as well.
  // Saved once the typing stops.
  const changeEveryday = (next: number) => {
    setEveryday(next);
    window.clearTimeout(saving.current);
    saving.current = window.setTimeout(async () => {
      const result = await updateWorkspace({ everydaySpending: next }).catch(() => ({ ok: false }));
      setNotSaved(!result.ok);
    }, 700);
  };

  const fold = (next: Set<PlainDate>) => {
    setClosed(next);
    const known = test.all.months.map((month) => month.start).filter((start) => next.has(start));
    document.cookie = `${CLOSED_COOKIE}=${formatClosed(known)}; path=/; max-age=31536000; samesite=lax`;
  };
  const toggle = (start: PlainDate) => {
    const next = new Set(closed);
    if (!next.delete(start)) next.add(start);
    fold(next);
  };
  const reveal = (start: PlainDate, id: string) => {
    if (closed.has(start)) toggle(start);
    // Once the month has opened, so there's something to scroll to.
    requestAnimationFrame(() =>
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" }),
    );
  };

  // A day with nothing on it leads to the last thing that happened before it:
  // that's what explains the balance on that day.
  const jump = (date: PlainDate) => {
    const days = journey.months.flatMap((month) => month.events.filter((event) => event.kind !== "everyday").map((event) => ({ day: event.date, start: month.start })));
    const target = days.filter(({ day }) => day <= date).at(-1) ?? days[0];
    if (!target) return;
    setSelected(target.day);
    reveal(target.start, `d-${target.day}`);
  };
  const pick = (start: PlainDate) => reveal(start, `m-${start}`);

  const allClosed = journey.months.every((month) => closed.has(month.start));
  const areas = new Map(
    journey.months.flatMap((month) => month.events.flatMap((event) => (event.area ? [[event.area.name, event.area]] : []))),
  );

  return (
    <CardColumns
      id="overview"
      count={cards}
      toolbar={
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <div>
            <h1 className="text-xl font-semibold">{t.overview.title}</h1>
            <p className="text-xs text-muted">{t.overview.subtitle}</p>
          </div>
          <div className="flex flex-wrap gap-1 rounded-lg bg-surface2 p-0.5 text-sm">
            {RANGES.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={n === range}
                onClick={() => {
                  setRange(n);
                  window.history.replaceState(null, "", `/overview?m=${n}`);
                }}
                className={cn("rounded-md px-3 py-1 transition", n === range ? "bg-accent text-white" : "text-muted hover:text-ink")}
              >
                {t.overview.months(n)}
              </button>
            ))}
          </div>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile label={t.overview.now} value={money(journey.balance)} good={journey.balance >= 0} />
        <Tile
          label={t.overview.runsOut}
          value={
            journey.balance < 0
              ? t.overview.already
              : journey.runsOutOn
                ? formatDate(journey.runsOutOn, "medium")
                : t.overview.never
          }
          good={journey.runsOutOn === null}
        />
        <Tile
          label={t.overview.lowest}
          value={money(journey.lowest.balance)}
          note={formatDate(journey.lowest.date, "medium")}
          good={journey.lowest.balance >= 0}
        />
      </div>

      <div className="grid gap-3 xl:grid-cols-3">
        <EverydayPanel
          value={everyday}
          onChange={changeEveryday}
          average={average}
          runsOutOn={test.all.runsOutOn}
          withoutRunsOutOn={test.noEveryday}
          failed={notSaved}
        />
        <PurchasePanel
          value={buy}
          onChange={changeBuy}
          today={base.today}
          runsOutOn={test.all.runsOutOn}
          withoutRunsOutOn={test.noPurchase}
          lowest={test.all.lowest}
        />
        <WhatIfPanel
          value={whatIf}
          onChange={changeWhatIf}
          payDates={test.payDates}
          first={test.first}
          range={range}
          needed={test.needed}
          runsOutOn={test.all.runsOutOn}
          shortOn={test.shortOn}
          withoutRunsOutOn={test.noIncome}
        />
      </div>

      <JourneyChart journey={journey} baseline={test.plain} selected={selected} onSelect={jump} />
      <MonthStrip months={journey.months} flow onPick={pick} />

      {undated.count > 0 && (
        <Link
          href="/debts"
          className="flex items-center gap-2 rounded-xl bg-warn-soft px-3 py-2 text-xs text-warn transition hover:brightness-125"
        >
          <HandCoins className="size-4 shrink-0" />
          <span>
            {t.overview.undated(undated.count)}{" "}
            <span className="tnum">
              ({[undated.owe && `−${money(undated.owe)}`, undated.owed && `+${money(undated.owed)}`].filter(Boolean).join(", ")})
            </span>
            , {t.overview.undatedBody}
          </span>
        </Link>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1">
        <h2 className="font-semibold">{t.overview.byMonth}</h2>
        <button
          type="button"
          onClick={() => {
            const next = new Set(closed);
            for (const { start } of journey.months) {
              if (allClosed) next.delete(start);
              else next.add(start);
            }
            fold(next);
          }}
          className="btn-ghost px-3 py-1.5 text-sm"
        >
          {allClosed ? <ChevronsUpDown className="size-4" /> : <ChevronsDownUp className="size-4" />}
          {allClosed ? t.overview.expandAll : t.overview.collapseAll}
        </button>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {[...areas.values()].map((area) => (
            <AreaKey key={area.name} area={area} />
          ))}
        </div>
      </div>

      <div className="card-columns">
        {journey.months.map((month) => (
          <MonthCard
            key={month.start}
            month={month}
            open={!closed.has(month.start)}
            onToggle={() => toggle(month.start)}
            selected={selected}
            onSelect={setSelected}
          />
        ))}
      </div>
    </CardColumns>
  );
}

function AreaKey({ area }: { area: NonNullable<JourneyEvent["area"]> }) {
  const { locale } = useI18n();
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="size-2.5 rounded-sm" style={{ backgroundColor: area.color }} />
      {displayName(area, locale)}
    </span>
  );
}

function Tile({ label, value, note, good }: { label: string; value: ReactNode; note?: string; good: boolean }) {
  return (
    <div className="card px-4 py-3">
      <div className="text-xs text-muted">{label}</div>
      <div className={cn("tnum text-xl font-semibold", good ? "text-income" : "text-expense")}>{value}</div>
      {note && <div className="text-xs text-muted">{note}</div>}
    </div>
  );
}

function MonthCard({
  month,
  open,
  onToggle,
  selected,
  onSelect,
}: {
  month: JourneyMonth;
  open: boolean;
  onToggle: () => void;
  selected: PlainDate | null;
  onSelect: (date: PlainDate) => void;
}) {
  const { t, money, month: formatMonth } = useI18n();
  const plain = (minor: number) => money(minor, { showCurrency: false });
  const signed = (minor: number) => money(minor, { showCurrency: false, signed: true });
  const tone = (minor: number) => (minor >= 0 ? "text-income" : "text-expense");
  // Comes off week by week, but four rows of it a month would only be noise.
  const events = month.events.filter((event) => event.kind !== "everyday");
  const everyday = month.events.reduce((sum, event) => sum + (event.kind === "everyday" ? event.amount : 0), 0);

  return (
    <section id={`m-${month.start}`} className="card scroll-mt-6 overflow-hidden">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className={cn(
            "block w-full px-3 py-2.5 text-start transition hover:brightness-125",
            month.opening >= 0 ? "bg-income-soft" : "bg-expense-soft",
          )}
        >
          <span className="flex items-baseline justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 font-semibold">
              <ChevronDown className={cn("size-4 shrink-0 text-muted transition", !open && "-rotate-90 rtl:rotate-90")} />
              <span className="truncate">{formatMonth(addDays(month.start, 14))}</span>
            </span>
            <span className="shrink-0 text-xs text-muted">
              {t.overview.start} <span className={cn("tnum text-base font-semibold", tone(month.opening))}>{plain(month.opening)}</span>
            </span>
          </span>
          <span className="tnum mt-1 flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-muted">
            <span>{t.overview.in} <span className={cn("text-sm font-semibold", month.in > 0 && "text-income")}>{signed(month.in)}</span></span>
            <span>{t.overview.out} <span className={cn("text-sm font-semibold", month.out > 0 && "text-expense")}>{signed(-month.out)}</span></span>
            <span>{t.overview.end} <span className={cn("text-sm font-semibold", tone(month.closing))}>{plain(month.closing)}</span></span>
          </span>
        </button>
      </h3>

      {open && (
        <div className="flex flex-col gap-0.5 px-1.5 py-1.5">
          {month.events.length === 0 && <p className="px-2 py-3 text-xs text-muted">{t.overview.nothing}</p>}
          {everyday !== 0 && (
            <div className="flex items-center gap-2 rounded-lg bg-surface2 px-2 py-1 text-sm">
              <ShoppingBasket className="mx-4 size-4 shrink-0 text-muted" />
              <span className="min-w-0 flex-1 truncate">{t.overview.everyday}</span>
              <span className="tnum shrink-0 font-medium text-expense">{signed(everyday)}</span>
            </div>
          )}
          {events.map((event, index) => (
            <EventRow
              key={event.key}
              event={event}
              firstOfDay={events[index - 1]?.date !== event.date}
              selected={selected === event.date}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/** One bill, debt or payment, on the colour of the area it belongs to. */
function EventRow({
  event,
  firstOfDay,
  selected,
  onSelect,
}: {
  event: JourneyEvent;
  firstOfDay: boolean;
  selected: boolean;
  onSelect: (date: PlainDate) => void;
}) {
  const { t, locale, money, date: formatDate } = useI18n();
  const plain = (minor: number) => money(minor, { showCurrency: false });
  const colour = event.area?.color;
  const { span } = event;
  const ending = !!span && !span.forever && span.after === 0;

  const props = {
    id: firstOfDay ? `d-${event.date}` : undefined,
    onMouseEnter: () => onSelect(event.date),
    style: colour
      ? { backgroundColor: `color-mix(in srgb, ${colour} 16%, transparent)`, borderInlineStartColor: colour }
      : undefined,
    className: cn(
      "flex items-center gap-2 rounded-lg border-s-[3px] border-transparent px-2 py-1 text-sm transition hover:brightness-125",
      event.kind === "test" && "border-dashed border-accent bg-accent-soft",
      !colour && event.kind !== "test" && "hover:bg-surface2",
      selected && "ring-1 ring-inset ring-accent",
    ),
  };
  const body = (
    <>
      <span className="w-12 shrink-0 text-xs text-muted">
        {firstOfDay ? formatDate(event.date, "short").replace(/[,،]?\s*\d{4}$/, "") : ""}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate">{locale === "ar" && event.titleAr ? event.titleAr : event.title}</span>
          {span && (
            <span
              className={cn("tnum shrink-0 text-[11px] text-muted", ending && "rounded bg-accent-soft px-1 text-accent")}
              title={
                span.forever ? t.plans.forever : ending || !span.last ? t.plans.lastOne : t.plans.moreAfter(span.after, formatDate(span.last, "medium"))
              }
            >
              {span.forever ? <Forever className="size-3.5" /> : ending ? t.plans.lastOne : <bdi dir="ltr">{`${span.place}/${span.of}`}</bdi>}
            </span>
          )}
        </span>
        <span className="block truncate text-[11px] text-muted">
          {[
            event.lateSince && t.overview.late(formatDate(event.lateSince, "short")),
            event.account && displayName(event.account, locale),
            event.category && displayName(event.category, locale),
            event.area && displayName(event.area, locale),
            t.overview.leaves(plain(event.balance)),
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      <span className={cn("tnum shrink-0 font-medium", event.amount >= 0 ? "text-income" : "text-expense")}>
        {money(event.amount, { showCurrency: false, signed: true })}
      </span>
    </>
  );
  return event.href ? <Link href={event.href} {...props}>{body}</Link> : <div {...props}>{body}</div>;
}
