"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { useI18n } from "@/lib/i18n/provider";
import { daysBetween, addDays, parts, type PlainDate } from "@/lib/dates";
import { toMajor, toMinor } from "@/lib/money";
import type { Journey, JourneyEvent, JourneyPoint } from "@/lib/journey-walk";

/** Checked for contrast and colour-blind separation on the card's own surface. */
const MAIN = "#5b73f5";
const SECOND = "#c98500";

const HEIGHT = 270;
const PAD = { top: 26, right: 18, bottom: 26, left: 60 };

/** Round numbers an axis can be read off: 0, 2,000, 4,000… */
function ticks(min: number, max: number): number[] {
  const rough = (max - min) / 4 || 1;
  const size = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * size).find((n) => n >= rough)!;
  const out: number[] = [];
  for (let n = Math.floor(min / step) * step; n < max + step; n += step) out.push(n);
  return out;
}

type Dot = { date: PlainDate; value: number };

/** The figure in force on a day: whatever the last change left it at. */
function at(line: Dot[], date: PlainDate): number | null {
  let value: number | null = null;
  for (const dot of line) {
    if (dot.date > date) break;
    value = dot.value;
  }
  return value;
}

/**
 * The balance as a line through time. It moves in steps, because money does:
 * nothing happens between the 2nd and the 15th, then the rent goes out.
 */
export function JourneyChart({
  journey,
  baseline,
  selected,
  onSelect,
}: {
  journey: Journey;
  /** The real line, while an income is being tried out. */
  baseline?: JourneyPoint[];
  selected: PlainDate | null;
  onSelect: (date: PlainDate) => void;
}) {
  const { t, money, date: formatDate, locale, currency, dir } = useI18n();
  const clip = useId();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<PlainDate | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const model = useMemo(() => {
    const past: Dot[] = journey.past.map((p) => ({ date: p.date, value: p.balance }));
    const ahead: Dot[] = journey.points.map((p) => ({ date: p.date, value: p.balance }));
    const main = [...past.filter((p) => p.date < journey.today), ...ahead];
    const second: Dot[] = baseline
      ? baseline.map((p) => ({ date: p.date, value: p.balance }))
      : journey.points.map((p) => ({ date: p.date, value: p.withoutDebts }));
    const hasSecond = !!baseline || journey.points.some((p) => p.balance !== p.withoutDebts);

    const events = new Map<PlainDate, JourneyEvent[]>();
    for (const month of journey.months) {
      for (const event of month.events) events.set(event.date, [...(events.get(event.date) ?? []), event]);
    }
    const values = [...main, ...(hasSecond ? second : [])].map((p) => p.value);
    return { main, second, hasSecond, events, min: Math.min(0, ...values), max: Math.max(0, ...values) };
  }, [journey, baseline]);
  const mainLabel = baseline ? t.overview.withTest : t.overview.withDebts;
  const secondLabel = baseline ? t.overview.withoutTest : t.overview.withoutDebts;

  const from = model.main[0].date;
  const days = Math.max(1, daysBetween(from, journey.until));
  const scale = ticks(toMajor(model.min, currency), toMajor(model.max, currency)).map((n) => toMinor(n, currency));
  const low = scale[0];
  const high = scale[scale.length - 1];

  // Time runs the way the page is read.
  const inner = Math.max(1, width - PAD.left - PAD.right);
  const rtl = dir === "rtl";
  const x = (date: PlainDate) => {
    const share = daysBetween(from, date) / days;
    return PAD.left + inner * (rtl ? 1 - share : share);
  };
  const y = (value: number) =>
    PAD.top + (HEIGHT - PAD.top - PAD.bottom) * (1 - (value - low) / (high - low || 1));

  const step = (line: Dot[]) =>
    line.reduce(
      (path, dot, i) => (i === 0 ? `M${x(dot.date)},${y(dot.value)}` : `${path}H${x(dot.date)}V${y(dot.value)}`),
      "",
    );
  const mainPath = step(model.main);
  const area = `${mainPath}V${y(0)}H${x(from)}Z`;

  // As many month names as fit without touching.
  const every = Math.max(1, Math.ceil(journey.months.length / Math.max(1, Math.floor(inner / 62))));
  const monthName = (date: PlainDate, first: boolean) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-JO-u-nu-latn" : "en-US", {
      month: "short",
      ...(first || parts(date).month === 1 ? { year: "2-digit" } : {}),
    }).format(new Date(parts(date).year, parts(date).month - 1, 15));

  const eventDays = [...model.events.keys()].sort();
  const cursor = hover ?? selected;

  const dateAt = (clientX: number): PlainDate => {
    const left = box.current!.getBoundingClientRect().left;
    const share = Math.min(1, Math.max(0, (clientX - left - PAD.left) / inner));
    const day = addDays(from, Math.round((rtl ? 1 - share : share) * days));
    // Snap to a day when something happens if one is within a finger's width.
    const near = eventDays
      .map((d) => ({ d, gap: Math.abs(x(d) - x(day)) }))
      .sort((a, b) => a.gap - b.gap)[0];
    return near && near.gap <= 12 ? near.d : day;
  };

  const move = (by: 1 | -1) => {
    const now = cursor ?? journey.today;
    const next = by > 0 ? eventDays.find((d) => d > now) : [...eventDays].reverse().find((d) => d < now);
    if (next) setHover(next);
  };

  const readout = cursor
    ? {
        balance: at(model.main, cursor),
        second: cursor >= journey.today ? at(model.second, cursor) : null,
        events: model.events.get(cursor) ?? [],
      }
    : null;
  const end = model.main[model.main.length - 1].value;
  const tipOnLeft = cursor ? x(cursor) > width / 2 : false;

  return (
    <section className="card p-4">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="font-semibold">{t.overview.chartTitle}</h2>
        {model.hasSecond && (
          <div className="flex gap-4 text-xs text-muted">
            <Key colour={MAIN} label={mainLabel} />
            <Key colour={SECOND} label={secondLabel} />
          </div>
        )}
      </div>
      <p className="text-xs text-muted">{t.overview.chartHint}</p>

      <div ref={box} className="relative" style={{ height: HEIGHT }} dir="ltr">
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`${t.overview.chartTitle}: ${money(journey.balance)} → ${money(end)}`}
            tabIndex={0}
            className="cursor-pointer touch-pan-y outline-none focus-visible:ring-1 focus-visible:ring-accent"
            onPointerMove={(event) => setHover(dateAt(event.clientX))}
            onPointerLeave={() => setHover(null)}
            onClick={(event) => onSelect(dateAt(event.clientX))}
            onBlur={() => setHover(null)}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                event.preventDefault();
                move((event.key === "ArrowRight") !== rtl ? 1 : -1);
              }
              if (event.key === "Enter" && cursor) onSelect(cursor);
            }}
          >
            <defs>
              <clipPath id={`${clip}-up`}>
                <rect x={0} y={0} width={width} height={y(0)} />
              </clipPath>
              <clipPath id={`${clip}-down`}>
                <rect x={0} y={y(0)} width={width} height={HEIGHT} />
              </clipPath>
            </defs>

            {scale.map((value) => (
              <g key={value}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(value)} y2={y(value)} stroke="rgb(var(--border))" strokeWidth={1} opacity={0.6} />
                <text x={PAD.left - 8} y={y(value) + 4} textAnchor="end" fontSize={11} fill="rgb(var(--text-muted))" className="tnum">
                  {toMajor(value, currency).toLocaleString("en-US")}
                </text>
              </g>
            ))}

            {journey.months.map((month, i) =>
              i % every === 0 && month.start >= from ? (
                <text key={month.start} x={x(month.start)} y={HEIGHT - 8} textAnchor={rtl ? "end" : "start"} fontSize={11} fill="rgb(var(--text-muted))">
                  {monthName(month.end, i === 0)}
                </text>
              ) : null,
            )}

            {/* Above zero there's money, below there isn't. The wash says so
                before a single number has been read. */}
            <path d={area} fill="rgb(var(--income))" opacity={0.13} clipPath={`url(#${clip}-up)`} />
            <path d={area} fill="rgb(var(--expense))" opacity={0.18} clipPath={`url(#${clip}-down)`} />
            <line x1={PAD.left} x2={width - PAD.right} y1={y(0)} y2={y(0)} stroke="rgb(var(--text-muted))" strokeWidth={1.5} strokeDasharray="6 4" />

            <line x1={x(journey.today)} x2={x(journey.today)} y1={PAD.top - 6} y2={HEIGHT - PAD.bottom} stroke="rgb(var(--text-muted))" strokeWidth={1} />
            <text x={x(journey.today)} y={PAD.top - 11} textAnchor="middle" fontSize={11} fill="rgb(var(--text))">
              {t.overview.today}
            </text>

            {model.hasSecond && <path d={step(model.second)} fill="none" stroke={SECOND} strokeWidth={2} strokeLinejoin="round" />}
            <path d={mainPath} fill="none" stroke={MAIN} strokeWidth={2} strokeLinejoin="round" />

            {/* The day it runs out is the one point everybody is looking for. */}
            {journey.runsOutOn && journey.balance >= 0 && (
              <circle cx={x(journey.runsOutOn)} cy={y(0)} r={5} fill="rgb(var(--expense))" stroke="rgb(var(--surface))" strokeWidth={2} />
            )}

            {cursor && readout?.balance != null && (
              <g pointerEvents="none">
                <line x1={x(cursor)} x2={x(cursor)} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke="rgb(var(--text))" strokeWidth={1} opacity={0.5} />
                {model.hasSecond && readout.second !== null && (
                  <circle cx={x(cursor)} cy={y(readout.second)} r={4} fill={SECOND} stroke="rgb(var(--surface))" strokeWidth={2} />
                )}
                <circle cx={x(cursor)} cy={y(readout.balance)} r={5} fill={MAIN} stroke="rgb(var(--surface))" strokeWidth={2} />
              </g>
            )}
          </svg>
        )}

        {hover && readout?.balance != null && (
          <div
            dir={dir}
            style={tipOnLeft ? { right: width - x(hover) + 12 } : { left: x(hover) + 12 }}
            className="pointer-events-none absolute top-6 z-10 w-60 rounded-xl border border-line bg-surface2 p-3 text-xs shadow-2xl"
          >
            <div className="mb-1.5 text-muted">{formatDate(hover, "medium")}</div>
            <Reading colour={MAIN} value={money(readout.balance)} label={mainLabel} />
            {model.hasSecond && readout.second !== null && (
              <Reading colour={SECOND} value={money(readout.second)} label={secondLabel} />
            )}
            {readout.events.length > 0 && (
              <div className="mt-2 flex flex-col gap-0.5 border-t border-line pt-2">
                {readout.events.slice(0, 6).map((event) => (
                  <div key={event.key} className="flex justify-between gap-2">
                    <span className="truncate text-muted">
                      {locale === "ar" && event.titleAr ? event.titleAr : event.title}
                    </span>
                    <span className="tnum shrink-0">{money(event.amount, { showCurrency: false, signed: true })}</span>
                  </div>
                ))}
                {readout.events.length > 6 && <span className="text-muted">+{readout.events.length - 6}</span>}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Key({ colour, label }: { colour: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-0.5 w-4 rounded" style={{ backgroundColor: colour }} />
      {label}
    </span>
  );
}

function Reading({ colour, value, label }: { colour: string; value: string; label: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="h-0.5 w-3 shrink-0 rounded" style={{ backgroundColor: colour }} />
      <span className="tnum shrink-0 whitespace-nowrap text-sm font-semibold text-ink">{value}</span>
      <span className="truncate text-muted">{label}</span>
    </div>
  );
}
