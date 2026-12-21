"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";

import { Sheet } from "@/components/ui/sheet";
import { goBack, setLeaveGuard } from "@/lib/trail";
import { EntryPickers } from "@/components/ui/entry-pickers";
import { DateField } from "@/components/ui/date-field";
import { createPlan, updatePlanFull } from "@/app/actions/plans";
import { useI18n } from "@/lib/i18n/provider";
import { parseAmount, toMajor } from "@/lib/money";
import { today, formatDate } from "@/lib/dates";
import { generateOccurrences, describeRule } from "@/lib/recurrence";
import { buildSchedule, computeInstallment } from "@/lib/installments";
import { cn } from "@/lib/cn";
import type { PickerData } from "@/lib/queries";
import type { Frequency } from "@/lib/enums";

/**
 * What the user picks. "subscription" is not a separate kind in the database —
 * it is a recurring plan with `isSubscription` set, so every code path that
 * generates and reschedules bills keeps working untouched.
 */
type Kind = "recurring" | "subscription" | "installment";
type EndMode = "never" | "date" | "count";


/** The plan being edited, or null when creating a new one. */
export type PlanFormValues = {
  id: string;
  kind: string;
  title: string;
  titleAr: string | null;
  amount: number;
  amountMode: string;
  currency: string;
  accountId: string;
  areaId: string | null;
  categoryId: string | null;
  note: string | null;
  freq: string;
  interval: number;
  byMonthDays: number[] | null;
  byWeekdays: number[] | null;
  startDate: string;
  endDate: string | null;
  count: number | null;
  isSubscription: boolean;
  txType: string;
  totalAmount: number | null;
  downPayment: number | null;
  /** Payments already recorded — reschedules leave these alone. */
  paidCount: number;
};

/**
 * One form for creating and editing, because every control is the same. The
 * only differences are where the initial values come from and which action the
 * submit calls.
 */
export function PlanForm({
  data,
  initialKind = "recurring",
  plan = null,
}: {
  data: PickerData;
  initialKind?: Kind;
  plan?: PlanFormValues | null;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  // Rent you collect repeats just like rent you pay.
  const [txType, setTxType] = useState<"expense" | "income">(plan?.txType === "income" ? "income" : "expense");

  const editing = plan !== null;
  const planCurrency = plan?.currency ?? "JOD";

  const [kind, setKind] = useState<Kind>(
    plan ? (plan.isSubscription ? "subscription" : (plan.kind as Kind)) : initialKind,
  );
  const [title, setTitle] = useState(plan?.title ?? "");
  const [startDate, setStartDate] = useState(plan?.startDate ?? today());

  const [accountId, setAccountId] = useState<string | null>(
    plan?.accountId ?? data.defaults.expense.accountId,
  );
  const [areaId, setAreaId] = useState<string | null>(
    plan ? plan.areaId : data.defaults.expense.areaId,
  );
  const [categoryId, setCategoryId] = useState<string | null>(plan?.categoryId ?? null);

  // Recurring
  const [amount, setAmount] = useState(
    plan && plan.kind === "recurring" ? String(toMajor(plan.amount, planCurrency)) : "",
  );
  const [amountMode, setAmountMode] = useState<"fixed" | "variable">(
    (plan?.amountMode as "fixed" | "variable") ?? "fixed",
  );
  const [freq, setFreq] = useState<Frequency>((plan?.freq as Frequency) ?? "monthly");
  const [interval, setInterval] = useState(plan?.interval ?? 1);
  const [monthDays, setMonthDays] = useState<number[]>(plan?.byMonthDays ?? []);
  const [weekdays, setWeekdays] = useState<number[]>(plan?.byWeekdays ?? []);
  const [endMode, setEndMode] = useState<EndMode>(
    plan?.endDate ? "date" : plan?.count ? "count" : "never",
  );
  const [endDate, setEndDate] = useState(plan?.endDate ?? "");
  const [count, setCount] = useState(plan?.count ?? 12);

  // Installment — both directions are live; whichever field you touch drives
  // the other, so you can enter a plan the way the shop quoted it to you.
  const [total, setTotal] = useState(
    plan?.totalAmount != null ? String(toMajor(plan.totalAmount, planCurrency)) : "",
  );
  const [monthly, setMonthly] = useState(
    plan && plan.kind === "installment" ? String(toMajor(plan.amount, planCurrency)) : "",
  );
  const [months, setMonths] = useState(plan?.count ?? 12);
  const [downPayment, setDownPayment] = useState(
    plan?.downPayment != null ? String(toMajor(plan.downPayment, planCurrency)) : "",
  );
  // Editing starts from the monthly figure, since that's what the plan stores.
  const [lastEdited, setLastEdited] = useState<"total" | "monthly">(
    editing ? "monthly" : "total",
  );

  const account = data.accounts.find((a) => a.id === accountId) ?? null;
  const currency = account?.currency ?? "JOD";

  // Plain computation, not useMemo: computeInstallment is a handful of integer
  // operations, and hand-memoising it defeated the React Compiler rather than
  // helping it.
  const installment = computeInstallment({
    totalAmount: lastEdited === "total" ? (parseAmount(total, currency) ?? 0) : null,
    monthlyAmount: lastEdited === "monthly" ? (parseAmount(monthly, currency) ?? 0) : null,
    months,
    downPayment: parseAmount(downPayment, currency) ?? 0,
  });

  // Keep the field the user isn't editing in sync with the computed figure.
  const shownTotal = lastEdited === "total" ? total : String(toMajor(installment.totalAmount, currency));
  const shownMonthly =
    lastEdited === "monthly" ? monthly : String(toMajor(installment.monthlyAmount, currency));

  const rule = {
    freq,
    interval,
    byMonthDays: freq === "monthly_days" ? monthDays : null,
    byWeekdays: freq === "weekly" ? weekdays : null,
    endOfMonthPolicy: "clamp" as const,
    startDate,
    endDate: endMode === "date" && endDate ? endDate : null,
    count: endMode === "count" ? count : null,
  };

  // Only ever five dates, so this is cheaper than the memo bookkeeping was.
  const preview =
    kind === "installment"
      ? buildSchedule(installment, startDate)
          .slice(0, 5)
          .map((entry) => entry.dueDate)
      : generateOccurrences(rule, { limit: 5, until: "2100-01-01" });

  // Compared as one string: cheaper to get right than tracking each field.
  const contents = JSON.stringify([
    kind, txType, title, startDate, accountId, areaId, categoryId, amount, amountMode, freq, interval,
    monthDays, weekdays, endMode, endDate, count, total, monthly, months, downPayment,
  ]);
  const [original] = useState(contents);
  const dirty = contents !== original;

  useEffect(() => {
    if (!dirty) return;
    setLeaveGuard(() => {
      setLeaving(true);
      return true;
    });
    return () => setLeaveGuard(null);
  }, [dirty]);

  /** Back to wherever this was opened from. */
  const leave = () => {
    setLeaveGuard(null);
    goBack((url) => router.push(url, { scroll: false }), pathname);
    router.refresh();
  };

  const submit = () => {
    if (pending) return;
    setError(null);
    if (!title.trim()) {
      setError(t.validation.required);
      return;
    }
    if (!accountId) {
      setError(t.txn.accountRequired);
      return;
    }

    const payload =
      kind === "installment"
        ? {
            kind: "installment" as const,
            title: title.trim(),
            titleAr: plan?.titleAr ?? null,
            note: plan?.note ?? null,
            txType: "expense" as const,
            accountId,
            areaId,
            categoryId,
            startDate,
            totalAmount: lastEdited === "total" ? (parseAmount(total, currency) ?? 0) : null,
            monthlyAmount: lastEdited === "monthly" ? (parseAmount(monthly, currency) ?? 0) : null,
            months,
            downPayment: parseAmount(downPayment, currency) ?? 0,
          }
        : {
            kind: "recurring" as const,
            title: title.trim(),
            titleAr: plan?.titleAr ?? null,
            note: plan?.note ?? null,
            txType,
            accountId,
            areaId,
            categoryId,
            startDate,
            amount: parseAmount(amount, currency) ?? 0,
            amountMode,
            isSubscription: kind === "subscription",
            freq,
            interval,
            byMonthDays: freq === "monthly_days" ? monthDays : null,
            byWeekdays: freq === "weekly" ? weekdays : null,
            endOfMonthPolicy: "clamp" as const,
            endDate: endMode === "date" && endDate ? endDate : null,
            count: endMode === "count" ? count : null,
          };

    if (kind !== "installment" && (payload as { amount: number }).amount <= 0) {
      setError(t.txn.amountRequired);
      return;
    }

    startTransition(async () => {
      if (plan) {
        // `kind` is fixed for an existing plan, so it's stripped before sending.
        const { kind: _kind, ...fields } = payload;
        void _kind;

        const result = await updatePlanFull(plan.id, fields);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        leave();
        return;
      }

      const result = await createPlan(payload);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      leave();
    });
  };

  return (
    // What it is on one side, how it's paid on the other.
    <div className="grid items-start gap-5 pb-8 lg:grid-cols-2 lg:gap-8">
      <div className="flex flex-col gap-5">
      {/* A plan's kind is fixed once it exists — an installment isn't a
          recurring bill with different settings, it's a different thing. */}
      {!editing && (
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface2 p-1">
          {(["recurring", "subscription", "installment"] as Kind[]).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setKind(option)}
              className={cn(
                "rounded-lg py-2 text-xs font-medium transition sm:text-sm",
                kind === option ? "bg-accent text-white" : "text-muted",
              )}
            >
              {option === "recurring"
                ? t.plans.recurring
                : option === "subscription"
                  ? t.plans.subscription
                  : t.plans.installments}
            </button>
          ))}
        </div>
      )}

      {/* Switching an existing plan between a bill and a subscription is just a
          label change, so it stays available while editing. */}
      {editing && plan.kind === "recurring" && (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1">
          {(["recurring", "subscription"] as Kind[]).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setKind(option)}
              className={cn(
                "rounded-lg py-2 text-sm font-medium transition",
                kind === option ? "bg-accent text-white" : "text-muted",
              )}
            >
              {option === "recurring" ? t.plans.recurring : t.plans.subscription}
            </button>
          ))}
        </div>
      )}

      {kind === "subscription" && !editing && (
        <p className="-mt-2 text-xs text-muted">{t.plans.subscriptionHint}</p>
      )}

      {editing && plan.paidCount > 0 && (
        <p className="rounded-xl bg-warn-soft px-3 py-2 text-xs text-warn">
          {t.plans.rescheduleNotice(plan.paidCount)}
        </p>
      )}

      {kind !== "installment" && (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1">
          {(["expense", "income"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={txType === option}
              onClick={() => {
                if (option !== txType) setCategoryId(null);
                setTxType(option);
              }}
              className={cn(
                "rounded-lg py-2 text-sm font-medium transition",
                txType !== option ? "text-muted" : option === "income" ? "bg-income text-white" : "bg-expense text-white",
              )}
            >
              {option === "income" ? t.plans.moneyIn : t.plans.moneyOut}
            </button>
          ))}
        </div>
      )}

      <div>
        <label className="label" htmlFor="plan-title">
          {t.common.name}
        </label>
        <input
          id="plan-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={
            kind === "installment" ? "iPhone" : kind === "subscription" ? "Netflix" : "Electricity"
          }
          className="field"
        />
      </div>

      <EntryPickers
        data={data}
        kind={kind === "installment" ? "expense" : txType}
        category={{ value: categoryId, onChange: setCategoryId }}
        account={{ value: accountId, onChange: setAccountId }}
        area={{ value: areaId, onChange: setAreaId }}
      />
      </div>

      <div className="flex flex-col gap-5">
      {kind !== "installment" ? (
        <RecurringFields
          {...{
            amount, setAmount, amountMode, setAmountMode, freq, setFreq, interval, setInterval,
            monthDays, setMonthDays, weekdays, setWeekdays, endMode, setEndMode, endDate,
            setEndDate, count, setCount, startDate, setStartDate, currency, rule,
          }}
        />
      ) : (
        <InstallmentFields
          {...{
            shownTotal, setTotal, shownMonthly, setMonthly, months, setMonths, downPayment,
            setDownPayment, setLastEdited, startDate, setStartDate, currency, installment,
          }}
        />
      )}

      <div className="card p-3">
        <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
          {t.recurrence.preview}
        </div>
        {kind !== "installment" && (
          <div className="mb-2 text-sm">{describeRule(rule, locale)}</div>
        )}
        <div className="flex flex-wrap gap-1.5">
          {preview.map((date) => (
            <span key={date} className="rounded-lg bg-surface2 px-2 py-1 text-xs text-muted">
              {formatDate(date, locale, "short")}
            </span>
          ))}
          {preview.length === 0 && <span className="text-xs text-muted">—</span>}
        </div>
      </div>

      {error && <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>}

      <button type="button" onClick={submit} disabled={pending} className="btn-primary">
        {pending ? t.common.saving : t.common.save}
      </button>
      </div>


      <Sheet open={leaving} onClose={() => setLeaving(false)} title={t.plans.leaveTitle} onConfirm={submit}>
        <div className="flex flex-col gap-4 p-4">
          <p className="text-sm text-muted">{t.plans.leaveBody}</p>
          {error && <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={leave} className="btn-ghost flex-1 text-expense">
              {t.plans.dontSave}
            </button>
            <button type="button" onClick={submit} disabled={pending} className="btn-primary flex-1">
              {pending ? t.common.saving : t.common.save}
            </button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}

function RecurringFields(props: {
  amount: string; setAmount: (v: string) => void;
  amountMode: "fixed" | "variable"; setAmountMode: (v: "fixed" | "variable") => void;
  freq: Frequency; setFreq: (v: Frequency) => void;
  interval: number; setInterval: (v: number) => void;
  monthDays: number[]; setMonthDays: (v: number[]) => void;
  weekdays: number[]; setWeekdays: (v: number[]) => void;
  endMode: EndMode; setEndMode: (v: EndMode) => void;
  endDate: string; setEndDate: (v: string) => void;
  count: number; setCount: (v: number) => void;
  startDate: string; setStartDate: (v: string) => void;
  currency: string;
  rule: Parameters<typeof describeRule>[0];
}) {
  const { t, locale } = useI18n();

  /*
   * Named cadences instead of a frequency chip plus a bare "interval" box.
   *
   * The engine always supported "every N months" — what it didn't do was say
   * so. Rent paid four times a year is `monthly` with an interval of 3, which
   * nobody should have to work out, so each preset carries how many times a
   * year it actually comes round.
   */
  const cadences: Array<{
    id: string;
    label: string;
    hint?: string;
    freq: Frequency;
    interval: number;
  }> = [
    { id: "weekly", label: t.recurrence.weekly, freq: "weekly", interval: 1 },
    { id: "fortnightly", label: t.recurrence.everyTwoWeeks, freq: "weekly", interval: 2 },
    {
      id: "monthly",
      label: t.recurrence.monthly,
      hint: t.recurrence.timesAYear(12),
      freq: "monthly",
      interval: 1,
    },
    {
      id: "two-monthly",
      label: t.recurrence.everyNMonths(2),
      hint: t.recurrence.timesAYear(6),
      freq: "monthly",
      interval: 2,
    },
    {
      id: "quarterly",
      label: t.recurrence.everyNMonths(3),
      hint: t.recurrence.timesAYear(4),
      freq: "monthly",
      interval: 3,
    },
    {
      id: "four-monthly",
      label: t.recurrence.everyNMonths(4),
      hint: t.recurrence.timesAYear(3),
      freq: "monthly",
      interval: 4,
    },
    {
      id: "half-yearly",
      label: t.recurrence.everyNMonths(6),
      hint: t.recurrence.timesAYear(2),
      freq: "monthly",
      interval: 6,
    },
    {
      id: "yearly",
      label: t.recurrence.yearly,
      hint: t.recurrence.timesAYear(1),
      freq: "yearly",
      interval: 1,
    },
    { id: "month-days", label: t.recurrence.monthlyDays, freq: "monthly_days", interval: 1 },
  ];

  const matched =
    cadences.find(
      (cadence) => cadence.freq === props.freq && cadence.interval === props.interval,
    ) ?? null;

  // Anything the presets don't cover — "every 5 months" — keeps its own row.
  const [showCustom, setShowCustom] = useState(matched === null);

  const customUnits: Array<{ freq: Frequency; label: string }> = [
    { freq: "weekly", label: t.recurrence.unitWeeks },
    { freq: "monthly", label: t.recurrence.unitMonths },
    { freq: "yearly", label: t.recurrence.unitYears },
  ];

  const toggle = (list: number[], value: number, set: (v: number[]) => void) => {
    set(list.includes(value) ? list.filter((n) => n !== value) : [...list, value].sort((a, b) => a - b));
  };

  const weekdayLabels = Array.from({ length: 7 }, (_, day) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-JO" : "en-US", { weekday: "short" }).format(
      new Date(2024, 0, 7 + day),
    ),
  );

  return (
    <>
      <div>
        <label className="label" htmlFor="plan-amount">
          {t.common.amount}
        </label>
        <div className="flex items-center gap-2">
          <input
            id="plan-amount"
            inputMode="decimal"
            value={props.amount}
            onChange={(event) => props.setAmount(event.target.value)}
            className="field tnum text-lg"
          />
          <span className="text-sm text-muted">{props.currency}</span>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1">
          {(["fixed", "variable"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => props.setAmountMode(mode)}
              className={cn(
                "rounded-lg py-1.5 text-xs font-medium transition",
                props.amountMode === mode ? "bg-accent text-white" : "text-muted",
              )}
            >
              {mode === "fixed" ? t.plans.fixedAmount : t.plans.variableAmount}
            </button>
          ))}
        </div>
        {props.amountMode === "variable" && (
          <p className="mt-1 text-xs text-muted">{t.plans.variableHint}</p>
        )}
      </div>

      <div>
        <span className="label">{t.recurrence.howOften}</span>
        <div className="flex flex-wrap gap-1.5">
          {cadences.map((cadence) => (
            <button
              key={cadence.id}
              type="button"
              onClick={() => {
                props.setFreq(cadence.freq);
                props.setInterval(cadence.interval);
                setShowCustom(false);
              }}
              className={cn(
                "chip flex-col items-start gap-0 py-1.5 leading-tight",
                !showCustom && matched?.id === cadence.id && "chip-active",
              )}
            >
              <span>{cadence.label}</span>
              {cadence.hint && <span className="text-[10px] opacity-70">{cadence.hint}</span>}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowCustom(true)}
            className={cn("chip", showCustom && "chip-active")}
          >
            {t.recurrence.custom}
          </button>
        </div>
      </div>

      {showCustom && (
        <div className="flex items-end gap-2">
          <div className="w-20">
            <label className="label" htmlFor="plan-interval">
              {t.recurrence.customEvery}
            </label>
            <input
              id="plan-interval"
              type="number"
              min={1}
              max={60}
              value={props.interval}
              onChange={(event) => props.setInterval(Math.max(1, Number(event.target.value) || 1))}
              className="field tnum"
            />
          </div>
          <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-surface2 p-1">
            {customUnits.map((unit) => (
              <button
                key={unit.freq}
                type="button"
                onClick={() => props.setFreq(unit.freq)}
                className={cn(
                  "rounded-lg py-2 text-xs font-medium transition",
                  props.freq === unit.freq ? "bg-accent text-white" : "text-muted",
                )}
              >
                {unit.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div>
        <span className="label">{t.plans.startDate}</span>
        <DateField
          value={props.startDate}
          onChange={props.setStartDate}
          variant="field"
          label={t.plans.startDate}
        />
      </div>

      {props.freq === "monthly_days" && (
        <div>
          <span className="label">{t.recurrence.onDays}</span>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => toggle(props.monthDays, day, props.setMonthDays)}
                className={cn(
                  "tnum rounded-lg py-1.5 text-xs transition",
                  props.monthDays.includes(day) ? "bg-accent text-white" : "bg-surface2 text-muted",
                )}
              >
                {day}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted">{t.recurrence.endOfMonthNote}</p>
        </div>
      )}

      {props.freq === "weekly" && (
        <div>
          <span className="label">{t.recurrence.onWeekdays}</span>
          <div className="grid grid-cols-7 gap-1">
            {weekdayLabels.map((label, day) => (
              <button
                key={label}
                type="button"
                onClick={() => toggle(props.weekdays, day, props.setWeekdays)}
                className={cn(
                  "rounded-lg py-1.5 text-xs transition",
                  props.weekdays.includes(day) ? "bg-accent text-white" : "bg-surface2 text-muted",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div>
        <span className="label">{t.plans.duration}</span>
        <div className="flex flex-wrap gap-1.5">
          {([
            ["never", t.plans.endsNever],
            ["date", t.plans.endsOn],
            ["count", t.plans.endsAfter],
          ] as Array<[EndMode, string]>).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => props.setEndMode(mode)}
              className={cn("chip", props.endMode === mode && "chip-active")}
            >
              {label}
            </button>
          ))}
        </div>

        {props.endMode === "date" && (
          <div className="mt-2">
            <DateField
              value={props.endDate || props.startDate}
              onChange={props.setEndDate}
              variant="field"
              label={t.plans.endDate}
            />
          </div>
        )}
        {props.endMode === "count" && (
          <input
            type="number"
            min={1}
            value={props.count}
            onChange={(event) => props.setCount(Math.max(1, Number(event.target.value) || 1))}
            className="field tnum mt-2"
          />
        )}
      </div>
    </>
  );
}

function InstallmentFields(props: {
  shownTotal: string; setTotal: (v: string) => void;
  shownMonthly: string; setMonthly: (v: string) => void;
  months: number; setMonths: (v: number) => void;
  downPayment: string; setDownPayment: (v: string) => void;
  setLastEdited: (v: "total" | "monthly") => void;
  startDate: string; setStartDate: (v: string) => void;
  currency: string;
  installment: ReturnType<typeof computeInstallment>;
}) {
  const { t, money } = useI18n();

  return (
    <>
      <p className="text-xs text-muted">{t.installment.editEither}</p>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="inst-total">
            {t.installment.totalAmount}
          </label>
          <input
            id="inst-total"
            inputMode="decimal"
            value={props.shownTotal}
            onChange={(event) => {
              props.setLastEdited("total");
              props.setTotal(event.target.value);
            }}
            className="field tnum"
          />
        </div>
        <div>
          <label className="label" htmlFor="inst-monthly">
            {t.installment.perMonth}
          </label>
          <input
            id="inst-monthly"
            inputMode="decimal"
            value={props.shownMonthly}
            onChange={(event) => {
              props.setLastEdited("monthly");
              props.setMonthly(event.target.value);
            }}
            className="field tnum"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="inst-months">
            {t.installment.months}
          </label>
          <input
            id="inst-months"
            type="number"
            min={1}
            max={360}
            value={props.months}
            onChange={(event) => props.setMonths(Math.max(1, Number(event.target.value) || 1))}
            className="field tnum"
          />
        </div>
        <div>
          <label className="label" htmlFor="inst-down">
            {t.installment.downPayment}
          </label>
          <input
            id="inst-down"
            inputMode="decimal"
            value={props.downPayment}
            onChange={(event) => props.setDownPayment(event.target.value)}
            placeholder="0"
            className="field tnum"
          />
        </div>
      </div>

      <div>
        <span className="label">{t.plans.startDate}</span>
        <DateField
          value={props.startDate}
          onChange={props.setStartDate}
          variant="field"
          label={t.plans.startDate}
        />
      </div>

      <div className="card flex flex-col gap-1.5 p-3 text-sm">
        <Line
          label={t.installment.perMonth}
          value={`${money(props.installment.monthlyAmount, { currency: props.currency })} × ${props.months}`}
          strong
        />
        {props.installment.downPayment > 0 && (
          <Line
            label={t.installment.downPayment}
            value={money(props.installment.downPayment, { currency: props.currency })}
          />
        )}
        <Line
          label={t.common.total}
          value={money(props.installment.totalPayable, { currency: props.currency })}
        />
      </div>
    </>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between">
      <span className="text-muted">{label}</span>
      <span className={cn("tnum", strong && "font-semibold")}>{value}</span>
    </div>
  );
}
