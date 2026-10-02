"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";

import { setLocale, updateWorkspace } from "@/app/actions/settings";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/cn";

export function LanguageSwitcher() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const choose = (next: "en" | "ar") => {
    startTransition(async () => {
      await setLocale(next);
      router.refresh();
    });
  };

  return (
    <div className="card p-3">
      <div className="mb-2 flex items-center gap-2 text-sm text-muted">
        <Languages className="size-4" />
        {t.settings.language}
      </div>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1">
        {([
          ["en", t.settings.english],
          ["ar", t.settings.arabic],
        ] as Array<["en" | "ar", string]>).map(([code, label]) => (
          <button
            key={code}
            type="button"
            disabled={pending}
            onClick={() => choose(code)}
            className={cn(
              "rounded-lg py-2 text-sm font-medium transition",
              locale === code ? "bg-accent text-white" : "text-muted",
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The financial month. Setting this to a salary day makes "this month"
 * everywhere in the app match the month the user actually lives in.
 */
export function MonthStartControl({ value }: { value: number }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const change = (day: number) => {
    startTransition(async () => {
      await updateWorkspace({ monthStartDay: day });
      router.refresh();
    });
  };

  return (
    <div className="card p-3">
      <label className="label" htmlFor="month-start">
        {t.settings.monthStartDay}
      </label>
      <select
        id="month-start"
        value={value}
        disabled={pending}
        onChange={(event) => change(Number(event.target.value))}
        className="field"
      >
        <option value={1}>{t.settings.calendarMonth}</option>
        {Array.from({ length: 27 }, (_, index) => index + 2).map((day) => (
          <option key={day} value={day}>
            {day}
          </option>
        ))}
      </select>
      <p className="mt-1 text-xs text-muted">{t.settings.monthStartHint}</p>
    </div>
  );
}
