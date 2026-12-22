"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { HandCoins } from "lucide-react";

import { CardColumns } from "@/components/ui/columns";
import { JourneyChart } from "./journey-chart";
import { MonthStrip } from "./month-strip";
import { useI18n } from "@/lib/i18n/provider";
import { displayName } from "@/lib/display";
import { addDays, type PlainDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import type { Journey, JourneyMonth } from "@/lib/journey";

const RANGES = [6, 12, 24];

/** The whole road ahead: a line to see its shape, and each month to see why. */
export function JourneyView({ journey, range, cards }: { journey: Journey; range: number; cards: number }) {
  const { t, money, date: formatDate } = useI18n();
  const [selected, setSelected] = useState<PlainDate | null>(null);

  const scrollTo = (id: string) =>
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" });

  // A day with nothing on it leads to the last thing that happened before it:
  // that's what explains the balance on that day.
  const jump = (date: PlainDate) => {
    const days = journey.months.flatMap((month) => month.events.map((event) => event.date));
    const target = days.filter((day) => day <= date).at(-1) ?? days[0];
    if (!target) return;
    setSelected(target);
    scrollTo(`d-${target}`);
  };

  const { undated } = journey;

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
          <div className="flex gap-1 rounded-lg bg-surface2 p-0.5 text-sm">
            {RANGES.map((n) => (
              <Link
                key={n}
                href={`/overview?m=${n}`}
                scroll={false}
                aria-current={n === range}
                className={cn("rounded-md px-3 py-1 transition", n === range ? "bg-accent text-white" : "text-muted hover:text-ink")}
              >
                {t.overview.months(n)}
              </Link>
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

      <JourneyChart journey={journey} selected={selected} onSelect={jump} />
      <MonthStrip months={journey.months} onPick={(start) => scrollTo(`m-${start}`)} />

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

      <div className="card-columns">
        {journey.months.map((month) => (
          <MonthCard key={month.start} month={month} selected={selected} onSelect={setSelected} />
        ))}
      </div>
    </CardColumns>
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
  selected,
  onSelect,
}: {
  month: JourneyMonth;
  selected: PlainDate | null;
  onSelect: (date: PlainDate) => void;
}) {
  const { t, locale, money, date: formatDate, month: formatMonth } = useI18n();
  const plain = (minor: number) => money(minor, { showCurrency: false });
  const tone = (minor: number) => (minor >= 0 ? "text-income" : "text-expense");

  return (
    <section id={`m-${month.start}`} className="card scroll-mt-6 overflow-hidden">
      <header className={cn("flex items-baseline justify-between px-3 py-2.5", month.opening >= 0 ? "bg-income-soft" : "bg-expense-soft")}>
        <h3 className="font-semibold">{formatMonth(addDays(month.start, 14))}</h3>
        <span className="text-xs text-muted">
          {t.overview.start} <span className={cn("tnum text-base font-semibold", tone(month.opening))}>{plain(month.opening)}</span>
        </span>
      </header>

      <div className="px-1.5 py-1">
        {month.events.length === 0 && <p className="px-2 py-3 text-xs text-muted">{t.overview.nothing}</p>}
        {month.events.map((event, index) => {
          const firstOfDay = month.events[index - 1]?.date !== event.date;
          return (
            <Link
              key={event.key}
              id={firstOfDay ? `d-${event.date}` : undefined}
              href={event.href}
              onMouseEnter={() => onSelect(event.date)}
              className={cn(
                "flex items-center gap-2 rounded-lg px-2 py-1 text-sm transition hover:bg-surface2",
                selected === event.date && "bg-accent-soft",
              )}
            >
              <span className="w-12 shrink-0 text-xs text-muted">
                {firstOfDay ? formatDate(event.date, "short").replace(/[,،]?\s*\d{4}$/, "") : ""}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{locale === "ar" && event.titleAr ? event.titleAr : event.title}</span>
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
              <span className={cn("tnum shrink-0 font-medium", tone(event.amount))}>
                {event.amount > 0 && "+"}
                {plain(event.amount)}
              </span>
            </Link>
          );
        })}
      </div>

      <footer className="flex items-baseline justify-between border-t border-line px-3 py-2 text-xs text-muted">
        <span className="tnum flex gap-3">
          <span>{t.overview.in} +{plain(month.in)}</span>
          <span>{t.overview.out} −{plain(month.out)}</span>
        </span>
        <span>
          {t.overview.end} <span className={cn("tnum text-sm font-semibold", tone(month.closing))}>{plain(month.closing)}</span>
        </span>
      </footer>
    </section>
  );
}
