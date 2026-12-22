"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";

import { useI18n } from "@/lib/i18n/provider";
import { parseAmount, toMajor, toMinor } from "@/lib/money";

/** An amount you can type, or nudge with − and + or the up and down keys. */
export function MoneyStepper({
  id,
  label,
  value,
  step,
  onChange,
}: {
  id: string;
  label: string;
  /** Minor units. */
  value: number;
  /** How much one press changes it, in whole units. Left out, there are no buttons. */
  step?: number;
  onChange: (next: number) => void;
}) {
  const { t, currency } = useI18n();
  const read = (text: string) => Math.max(0, parseAmount(text, currency) ?? 0);
  const write = (minor: number) => (minor > 0 ? String(toMajor(minor, currency)) : "");
  const [text, setText] = useState(write(value));
  // Changed from outside, by a button beside it. Typing never lands here.
  if (read(text) !== value) setText(write(value));

  const nudge = (by: number) => onChange(Math.max(0, value + by * toMinor(step ?? 50, currency)));
  const button = "rounded-lg bg-surface2 px-2 py-2.5 text-muted transition hover:text-ink disabled:opacity-40";

  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <div className="flex items-center gap-1">
        {step && <button type="button" title={t.overview.less} aria-label={t.overview.less} disabled={value === 0} onClick={() => nudge(-1)} className={button}>
          <Minus className="size-4" />
        </button>}
        <input
          id={id}
          value={text}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          onChange={(event) => {
            setText(event.target.value);
            onChange(read(event.target.value));
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            nudge(event.key === "ArrowUp" ? 1 : -1);
          }}
          className="field tnum w-24 px-2 py-2 text-center text-base font-semibold"
        />
        {step && <button type="button" title={t.overview.more} aria-label={t.overview.more} onClick={() => nudge(1)} className={button}>
          <Plus className="size-4" />
        </button>}
      </div>
    </div>
  );
}
