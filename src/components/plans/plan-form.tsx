"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { OptionPicker, type Option } from "@/components/ui/option-picker";
import { DateField } from "@/components/ui/date-field";
import { IconBadge } from "@/components/ui/icon";
import { createPlan, updatePlanFull } from "@/app/actions/plans";
import { useI18n } from "@/lib/i18n/provider";
import { displayName } from "@/lib/display";
import { parseAmount, toMajor } from "@/lib/money";
import { today, formatDate } from "@/lib/dates";
import { generateOccurrences, describeRule } from "@/lib/recurrence";
import { buildSchedule, computeInstallment } from "@/lib/installments";
import { cn } from "@/lib/cn";
import type { PickerData } from "@/lib/queries";
import type { Frequency } from "@/lib/enums";

type Kind = "recurring" | "installment";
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
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const editing = plan !== null;
  const planCurrency = plan?.currency ?? "JOD";

  const [kind, setKind] = useState<Kind>((plan?.kind as Kind) ?? initialKind);
  const [title, setTitle] = useState(plan?.title ?? "");
  const [startDate, setStartDate] = useState(plan?.startDate ?? today());
  const [picker, setPicker] = useState<"account" | "area" | "category" | null>(null);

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

  const accountOptions: Option[] = data.accounts.map((a) => ({
    id: a.id, label: displayName(a, locale), icon: a.icon, color: a.color,
  }));
  const areaOptions: Option[] = data.areas.map((a) => ({
    id: a.id, label: displayName(a, locale), icon: a.icon, color: a.color,
  }));
  const categoryOptions: Option[] = useMemo(() => {
    const parents = new Map(data.categories.filter((c) => !c.parentId).map((c) => [c.id, c]));
    return data.categories
      .filter((c) => c.kind !== "income")
      .filter((c) => !data.categories.some((child) => child.parentId === c.id))
      .map((c) => ({
        id: c.id, label: displayName(c, locale), icon: c.icon, color: c.color,
        group: c.parentId ? displayName(parents.get(c.parentId), locale) : null,
      }));
  }, [data.categories, locale]);

  const selectedCategory = data.categories.find((c) => c.id === categoryId) ?? null;
  const selectedArea = data.areas.find((a) => a.id === areaId) ?? null;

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

  const submit = () => {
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
            txType: "expense" as const,
            accountId,
            areaId,
            categoryId,
            startDate,
            amount: parseAmount(amount, currency) ?? 0,
            amountMode,
            freq,
            interval,
            byMonthDays: freq === "monthly_days" ? monthDays : null,
            byWeekdays: freq === "weekly" ? weekdays : null,
            endOfMonthPolicy: "clamp" as const,
            endDate: endMode === "date" && endDate ? endDate : null,
            count: endMode === "count" ? count : null,
          };

    if (kind === "recurring" && (payload as { amount: number }).amount <= 0) {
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
        router.push(`/plans/${plan.id}`);
        router.refresh();
        return;
      }

      const result = await createPlan(payload);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push(`/plans/${result.data.id}`);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-5 pb-8">
      {/* A plan's kind is fixed once it exists — an installment isn't a
          recurring bill with different settings, it's a different thing. */}
      {!editing && (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1">
          {(["recurring", "installment"] as Kind[]).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setKind(option)}
              className={cn(
                "rounded-lg py-2 text-sm font-medium transition",
                kind === option ? "bg-accent text-white" : "text-muted",
              )}
            >
              {option === "recurring" ? t.plans.recurring : t.plans.installments}
            </button>
          ))}
        </div>
      )}

      {editing && plan.paidCount > 0 && (
        <p className="rounded-xl bg-warn-soft px-3 py-2 text-xs text-warn">
          {t.plans.rescheduleNotice(plan.paidCount)}
        </p>
      )}

      <div>
        <label className="label" htmlFor="plan-title">
          {t.common.name}
        </label>
        <input
          id="plan-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={kind === "recurring" ? "Electricity" : "iPhone"}
          className="field"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Chip
          label={account ? displayName(account, locale) : t.quickAdd.pickAccount}
          icon={account?.icon}
          color={account?.color}
          onClick={() => setPicker("account")}
          placeholder={!account}
        />
        <Chip
          label={selectedCategory ? displayName(selectedCategory, locale) : t.quickAdd.pickCategory}
          icon={selectedCategory?.icon}
          color={selectedCategory?.color}
          onClick={() => setPicker("category")}
          placeholder={!selectedCategory}
        />
        <Chip
          label={selectedArea ? displayName(selectedArea, locale) : t.quickAdd.pickArea}
          icon={selectedArea?.icon}
          color={selectedArea?.color}
          onClick={() => setPicker("area")}
          placeholder={!selectedArea}
        />
      </div>

      {kind === "recurring" ? (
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
        {kind === "recurring" && (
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

      <OptionPicker
        open={picker === "account"}
        onClose={() => setPicker(null)}
        title={t.common.account}
        options={accountOptions}
        selectedId={accountId}
        onSelect={setAccountId}
      />
      <OptionPicker
        open={picker === "category"}
        onClose={() => setPicker(null)}
        title={t.common.category}
        options={categoryOptions}
        selectedId={categoryId}
        onSelect={setCategoryId}
        allowNone
        noneLabel={t.common.none}
      />
      <OptionPicker
        open={picker === "area"}
        onClose={() => setPicker(null)}
        title={t.common.area}
        options={areaOptions}
        selectedId={areaId}
        onSelect={setAreaId}
        allowNone
        noneLabel={t.common.none}
      />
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

  const frequencies: Array<{ id: Frequency; label: string }> = [
    { id: "monthly", label: t.recurrence.monthly },
    { id: "monthly_days", label: t.recurrence.monthlyDays },
    { id: "weekly", label: t.recurrence.weekly },
    { id: "yearly", label: t.recurrence.yearly },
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
        <span className="label">{t.recurrence.repeats}</span>
        <div className="flex flex-wrap gap-1.5">
          {frequencies.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => props.setFreq(option.id)}
              className={cn("chip", props.freq === option.id && "chip-active")}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-end gap-3">
        <div className="w-24">
          <label className="label" htmlFor="plan-interval">
            {t.recurrence.everyN(props.interval, "")}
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
        <div className="flex-1">
          <span className="label">{t.plans.startDate}</span>
          <DateField
            value={props.startDate}
            onChange={props.setStartDate}
            variant="field"
            label={t.plans.startDate}
          />
        </div>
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

function Chip({
  label, icon, color, onClick, placeholder,
}: {
  label: string; icon?: string | null; color?: string | null;
  onClick: () => void; placeholder?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("chip", placeholder ? "border-dashed text-muted" : "chip-active")}
    >
      {!placeholder && <IconBadge name={icon} color={color} size="sm" className="-ms-2 size-6" />}
      <span className="max-w-[9rem] truncate">{label}</span>
    </button>
  );
}
