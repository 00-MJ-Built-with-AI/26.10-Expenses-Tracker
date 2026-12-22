"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlarmClock, HandCoins } from "lucide-react";

import { DateField } from "@/components/ui/date-field";
import { CategoryTag, EntryTags } from "@/components/ui/entry-tags";
import { DebtEditor, outstandingOf, SettleSheet } from "@/components/debts/debt-sheets";
import { OccurrenceEditor } from "@/components/plans/occurrence-editor";
import { patchDebt } from "@/app/actions/debts";
import { editPlanOccurrence, setPlanTags } from "@/app/actions/plans";
import { ConfirmPaymentSheet } from "./confirm-payment-sheet";
import { useI18n } from "@/lib/i18n/provider";
import { isRowClick } from "@/lib/click";
import { displayTitle } from "@/lib/display";
import { installmentLabel, installmentPosition } from "@/lib/installments";
import { relativeDays, today } from "@/lib/dates";
import { cn } from "@/lib/cn";
import type { DebtRecord, DueOccurrence } from "@/lib/queries";

type Item =
  | { kind: "bill"; id: string; date: string | null; bill: DueOccurrence }
  | { kind: "debt"; id: string; date: string | null; debt: DebtRecord };

/**
 * Everything that wants paying — bills, installments and debts in one list, by
 * date. Overdue items are tinted red and come first: the whole reason this list
 * exists is so nothing quietly slips past its date.
 *
 * Click a row to edit it. The tags, the date and the amount each do their own
 * thing without opening it.
 */
export function DueList({
  occurrences,
  debts = [],
  compact = false,
  phoneLimit,
}: {
  occurrences: DueOccurrence[];
  debts?: DebtRecord[];
  compact?: boolean;
  /** Rows past this one are left out on small screens only. */
  phoneLimit?: number;
}) {
  const { t } = useI18n();
  const [paying, setPaying] = useState<Item | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);

  const items: Item[] = [
    ...occurrences.map((bill) => ({ kind: "bill" as const, id: bill.id, date: bill.dueDate, bill })),
    ...debts.map((debt) => ({ kind: "debt" as const, id: debt.id, date: debt.dueDate, debt })),
  ].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));

  if (items.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
        {t.home.nothingDue}
      </p>
    );
  }

  // Home shows a desktop's worth; a phone, where this sits above recent
  // activity, stops at six.
  const rows = compact ? items.slice(0, 14) : items;
  const onPhone = phoneLimit ?? (compact ? 6 : Infinity);
  const close = () => {
    setPaying(null);
    setEditing(null);
  };

  return (
    <>
      <div className="card divide-y divide-line/60 p-1">
        {rows.map((item, index) => (
          <div key={item.id} className={cn(index >= onPhone && "max-lg:hidden")}>
            {item.kind === "bill" ? (
              <BillRow bill={item.bill} onPay={() => setPaying(item)} onEdit={() => setEditing(item)} />
            ) : (
              <DebtRow debt={item.debt} onPay={() => setPaying(item)} onEdit={() => setEditing(item)} />
            )}
          </div>
        ))}
      </div>

      {paying?.kind === "bill" && <ConfirmPaymentSheet key={paying.id} occurrence={paying.bill} onClose={close} />}
      {paying?.kind === "debt" && <SettleSheet key={paying.id} entry={paying.debt} onClose={close} />}
      {editing?.kind === "bill" && (
        <OccurrenceEditor key={editing.id} occurrence={editing.bill} showPast={editing.bill.seq > 1} onClose={close} />
      )}
      {editing?.kind === "debt" && (
        <DebtEditor
          key={editing.id}
          entry={editing.debt}
          initialPersonId={editing.debt.personId}
          onClose={close}
        />
      )}
    </>
  );
}

const ROW =
  "flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-surface2/60 lg:py-1.5";

function BillRow({ bill, onPay, onEdit }: { bill: DueOccurrence; onPay: () => void; onEdit: () => void }) {
  const { t, locale, date: formatDate } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const { plan } = bill;

  // A new tag nearly always means the bill itself moved to another card, so
  // that's what a click does; one odd month is the case you ask for.
  const [onlyThis, setOnlyThis] = useState(false);
  const tag = (fields: { accountId?: string; areaId?: string | null; categoryId?: string | null }) =>
    startTransition(async () => {
      if (onlyThis) await editPlanOccurrence({ occurrenceId: bill.id, scope: "this", fields });
      else await setPlanTags(plan.id, fields);
      router.refresh();
    });

  /*
   * Moving the date of a single bill — the electricity landed a week later than
   * usual — is a "this one only" edit, so it writes an exception and leaves
   * every other month of the series where it is.
   */
  const reschedule = (next: string) =>
    startTransition(async () => {
      await editPlanOccurrence({ occurrenceId: bill.id, scope: "this", fields: { dueDate: next } });
      router.refresh();
    });

  const reach = (
    <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface2 p-0.5 text-xs">
      {[false, true].map((only) => (
        <button
          key={String(only)}
          type="button"
          aria-pressed={onlyThis === only}
          onClick={() => setOnlyThis(only)}
          className={cn("rounded-md py-1 transition", onlyThis === only ? "bg-accent text-white" : "text-muted")}
        >
          {only ? t.plans.onlyThis : t.plans.wholePlan}
        </button>
      ))}
    </div>
  );

  const account = bill.account ?? plan.account;
  const { span } = bill;
  // "Month 5 of 36 · 31 more until Nov 28, 2029"
  const place = span && [
    plan.kind === "installment" && installmentLabel(installmentPosition(span.place, plan.count, plan.downPayment), t),
    span.forever
      ? t.plans.forever
      : span.after > 0 && span.last
        ? t.plans.moreAfter(span.after, formatDate(span.last, "medium"))
        : t.plans.lastOne,
  ].filter(Boolean).join(" · ");

  return (
    <div onClick={(event) => isRowClick(event) && onEdit()} className={cn(ROW, pending && "opacity-60")}>
      <CategoryTag
        category={bill.category ?? plan.category}
        fallback={plan.account}
        kind={plan.txType === "income" ? "income" : "expense"}
        onPick={(categoryId) => tag({ categoryId })}
        footer={reach}
      />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
          <button
            type="button"
            onClick={onEdit}
            className="min-w-0 max-w-full truncate text-start font-medium hover:text-accent"
          >
            {displayTitle(plan, locale)}
          </button>
          <EntryTags
            account={account}
            area={bill.area ?? plan.area}
            category={bill.category ?? plan.category}
            kind={plan.txType === "income" ? "income" : "expense"}
            onCategory={(categoryId) => tag({ categoryId })}
            onAccount={(id) => id && tag({ accountId: id })}
            onArea={(areaId) => tag({ areaId })}
            footer={reach}
          />
        </div>
        <DueLine date={bill.dueDate} onMove={reschedule} extra={place} />
      </div>

      <PayButton
        amount={bill.plannedAmount}
        currency={plan.currency}
        incoming={plan.txType === "income"}
        late={bill.dueDate < today()}
        label={plan.amountMode === "variable" ? t.plans.estimated : t.due.markPaid}
        onClick={onPay}
      />
    </div>
  );
}

function DebtRow({ debt, onPay, onEdit }: { debt: DebtRecord; onPay: () => void; onEdit: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const lent = debt.direction === "lent";
  const patch = (change: Parameters<typeof patchDebt>[1]) =>
    startTransition(async () => {
      await patchDebt(debt.id, change);
      router.refresh();
    });

  return (
    <div onClick={(event) => isRowClick(event) && onEdit()} className={cn(ROW, pending && "opacity-60")}>
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-full",
          lent ? "bg-income-soft text-income" : "bg-expense-soft text-expense",
        )}
      >
        <HandCoins className="size-5" />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
          <button
            type="button"
            onClick={onEdit}
            className="min-w-0 max-w-full truncate text-start font-medium hover:text-accent"
          >
            {[debt.person.name, debt.note].filter(Boolean).join(" · ")}
          </button>
          <EntryTags
            account={debt.account}
            area={debt.area}
            accountClearable
            onAccount={(accountId) => patch({ accountId })}
            onArea={(areaId) => patch({ areaId })}
          />
        </div>
        <DueLine
          date={debt.dueDate}
          onMove={(dueDate) => patch({ dueDate })}
          extra={lent ? t.debts.lent : t.debts.borrowed}
        />
      </div>

      <PayButton
        amount={outstandingOf(debt)}
        currency={debt.currency}
        incoming={lent}
        late={!!debt.dueDate && debt.dueDate < today()}
        label={lent ? t.debts.theyRepaid : t.debts.payThem}
        onClick={onPay}
      />
    </div>
  );
}

/** "in 9 days · Dec 31 · I owe them", where the date can be clicked and moved. */
function DueLine({
  date,
  onMove,
  extra,
}: {
  date: string | null;
  onMove: (next: string) => void;
  extra: string | null;
}) {
  const { t } = useI18n();
  const offset = date ? relativeDays(date, today()) : null;
  const late = offset !== null && offset < 0;

  return (
    <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted max-lg:mt-0.5">
      {offset !== null && (
        <>
          <span className={cn("shrink-0", late && "text-expense")}>
            {late && <AlarmClock className="me-0.5 inline size-3" />}
            {late ? t.due.daysLate(Math.abs(offset)) : offset === 0 ? t.home.dueToday : t.due.inDays(offset)}
          </span>
          <span>·</span>
        </>
      )}
      <DateField
        value={date}
        onChange={onMove}
        variant="inline"
        label={t.due.title}
        placeholder={t.debts.noDueDate}
      />
      {extra && (
        <span className="min-w-0">
          <span className="me-1.5">·</span>
          {extra}
        </span>
      )}
    </div>
  );
}

function PayButton({
  amount,
  currency,
  incoming,
  late,
  label,
  onClick,
}: {
  amount: number;
  currency: string;
  incoming: boolean;
  late: boolean;
  label: string;
  onClick: () => void;
}) {
  const { money } = useI18n();
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "shrink-0 rounded-xl px-3 py-2 text-end transition hover:ring-1 hover:ring-accent/60 active:scale-95 lg:py-1",
        late ? "bg-expense-soft" : "bg-surface2",
      )}
    >
      <span className={cn("tnum block font-semibold", incoming ? "text-income" : "text-expense")}>
        {money(amount, { currency, showCurrency: false })}
      </span>
      <span className="block text-[10px] text-muted">{label}</span>
    </button>
  );
}
