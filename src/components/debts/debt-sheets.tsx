"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw, Trash2 } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { DateField } from "@/components/ui/date-field";
import { EntryPickers } from "@/components/ui/entry-pickers";
import { HistoryPanel } from "@/components/history/history-panel";
import { usePickerData } from "@/components/quick-add/quick-add-provider";
import { removeDebt, reopenDebt, saveDebt, settleDebt } from "@/app/actions/debts";
import { useI18n } from "@/lib/i18n/provider";
import { parseAmount, toMajor } from "@/lib/money";
import { today, type PlainDate } from "@/lib/dates";
import { paysFrom } from "@/lib/card";
import { cn } from "@/lib/cn";
import type { DebtRecord } from "@/lib/queries";

export const outstandingOf = (entry: DebtRecord) => entry.amount - entry.settledAmount;
export const isSettled = (entry: DebtRecord) => outstandingOf(entry) <= 0;

/**
 * Creates a debt, and edits one — including every date on it. The same sheet
 * does both so there's one place to learn.
 */
export function DebtEditor({
  entry,
  initialPersonId,
  onClose,
}: {
  entry?: DebtRecord;
  initialPersonId: string | null;
  onClose: () => void;
}) {
  const { t, currency, money } = useI18n();
  const data = usePickerData();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [personId, setPersonId] = useState<string | null>(initialPersonId);
  // A new debt starts as money you owe; lending is the rarer case.
  const [direction, setDirection] = useState<"lent" | "borrowed">(
    entry?.direction === "lent" ? "lent" : "borrowed",
  );
  const [amount, setAmount] = useState(
    entry ? String(toMajor(entry.amount, entry.currency)) : "",
  );
  const [date, setDate] = useState<PlainDate>(entry?.date ?? today());
  const [dueDate, setDueDate] = useState<PlainDate | null>(entry?.dueDate ?? null);
  const [settledDate, setSettledDate] = useState<PlainDate | null>(entry?.settledDate ?? null);
  const [note, setNote] = useState(entry?.note ?? "");
  const [accountId, setAccountId] = useState<string | null>(entry?.accountId ?? null);
  const [areaId, setAreaId] = useState<string | null>(
    entry ? entry.areaId : data.defaults.expense.areaId,
  );

  const settled = entry ? isSettled(entry) : false;

  const save = () => {
    if (pending) return;
    setError(null);
    const minor = parseAmount(amount, currency) ?? 0;
    if (!personId) {
      setError(t.debts.pickPerson);
      return;
    }
    if (minor <= 0) {
      setError(t.txn.amountRequired);
      return;
    }

    startTransition(async () => {
      const result = await saveDebt(entry?.id ?? null, {
        personId,
        direction,
        amount: minor,
        date,
        dueDate,
        settledDate,
        note: note.trim() || null,
        accountId,
        areaId,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  };

  const reopen = () =>
    startTransition(async () => {
      if (!entry) return;
      const result = await reopenDebt(entry.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });

  const remove = () =>
    startTransition(async () => {
      if (!entry) return;
      await removeDebt(entry.id);
      router.refresh();
      onClose();
    });

  return (
      <Sheet
        open
        onClose={onClose}
        title={entry ? t.debts.editEntry : t.debts.newEntry}
        onConfirm={save}
        className="md:max-w-3xl"
        action={
          entry ? (
            <button
              type="button"
              aria-label={t.common.delete}
              onClick={remove}
              className="rounded-lg p-2 text-expense transition active:bg-surface2"
            >
              <Trash2 className="size-5" />
            </button>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-4 p-4">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.history.fields.personId}>
            {data.people.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={p.id === personId}
                onClick={() => setPersonId(p.id)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-sm transition",
                  p.id === personId
                    ? "border-accent bg-accent font-medium text-white"
                    : "border-line bg-surface2 hover:border-accent/60",
                )}
              >
                {p.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1">
            {(["borrowed", "lent"] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setDirection(value)}
                className={cn(
                  "rounded-lg py-2 text-xs font-medium transition",
                  direction === value
                    ? value === "lent"
                      ? "bg-income text-white"
                      : "bg-expense text-white"
                    : "text-muted",
                )}
              >
                {value === "lent" ? t.debts.lent : t.debts.borrowed}
              </button>
            ))}
          </div>

          <div>
            <label className="label" htmlFor="debt-amount">
              {t.common.amount}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="debt-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                onFocus={(event) => event.target.select()}
                className="field tnum text-2xl font-semibold"
                autoFocus
              />
              <span className="text-sm text-muted">{currency}</span>
            </div>
            {entry && entry.settledAmount > 0 && !settled && (
              <p className="mt-1 text-xs text-muted">
                {t.debts.remainingOf(
                  money(outstandingOf(entry), { currency: entry.currency }),
                  money(entry.amount, { currency: entry.currency }),
                )}
              </p>
            )}
          </div>

          {/* The two dates that matter: when it started, and when it's owed
              back. Both open the calendar on the first tap. */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="label">{t.debts.dateTaken}</span>
              <DateField value={date} onChange={setDate} variant="field" label={t.debts.dateTaken} />
            </div>
            <div>
              <span className="label">{t.debts.dueBack}</span>
              <DateField
                value={dueDate}
                onChange={setDueDate}
                onClear={() => setDueDate(null)}
                variant="field"
                label={t.debts.dueBack}
                placeholder={t.debts.setDueDate}
              />
            </div>
          </div>

          {settled && (
            <div>
              <span className="label">{t.debts.paidBackOn}</span>
              <DateField
                value={settledDate}
                onChange={setSettledDate}
                variant="field"
                label={t.debts.paidBackOn}
                placeholder={t.debts.setDueDate}
              />
            </div>
          )}

          <div>
            <label className="label" htmlFor="debt-note">
              {t.common.note}
            </label>
            <input
              id="debt-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="field"
            />
          </div>

          <EntryPickers
            data={data}
            kind="expense"
            account={{
              title: t.common.account,
              value: accountId,
              // Optional here, unlike on a payment, so a second click clears it.
              onChange: (id) => setAccountId((current) => (current === id ? null : id)),
            }}
            area={{ value: areaId, onChange: setAreaId }}
          />

          {error && <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>}

          {settled && (
            <button
              type="button"
              onClick={reopen}
              disabled={pending}
              className="btn-ghost w-full text-sm"
            >
              <RotateCcw className="size-4" />
              {t.debts.reopen}
            </button>
          )}

          {entry && <HistoryPanel entity="DebtEntry" rowId={entry.id} onUndone={onClose} />}

          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="btn-ghost flex-1">
              {t.common.cancel}
            </button>
            <button type="button" onClick={save} disabled={pending} className="btn-primary flex-1">
              {pending ? t.common.saving : t.common.save}
            </button>
          </div>
        </div>
      </Sheet>

  );
}

/**
 * Money going back, either way. Picking an account records it there as well,
 * which is what keeps the balance true; leaving it out only lowers the debt.
 */
export function SettleSheet({ entry, onClose }: { entry: DebtRecord; onClose: () => void }) {
  const { t, money } = useI18n();
  const data = usePickerData();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const lent = entry.direction === "lent";
  const outstanding = outstandingOf(entry);
  const [amount, setAmount] = useState(String(toMajor(outstanding, entry.currency)));
  const [paidOn, setPaidOn] = useState<PlainDate>(today());
  const [accountId, setAccountId] = useState<string | null>(
    () => {
      const usual = entry.accountId ?? (lent ? data.defaults.income.accountId : data.defaults.expense.accountId);
      return usual && paysFrom(usual, data.accounts);
    },
  );
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    if (pending) return;
    setError(null);
    const minor = parseAmount(amount, entry.currency) ?? 0;
    if (minor <= 0) {
      setError(t.txn.amountRequired);
      return;
    }

    startTransition(async () => {
      const result = await settleDebt(entry.id, minor, paidOn, accountId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={lent ? t.debts.theyRepaidTitle : t.debts.payThemTitle}
      onConfirm={submit}
      className="md:max-w-xl"
    >
      <div className="flex flex-col gap-4 p-4">
        <p className="text-sm text-muted">
          <span className="font-medium text-ink">{[entry.person.name, entry.note].filter(Boolean).join(" · ")}</span>
          {" — "}
          {t.debts.outstanding}: {money(outstanding, { currency: entry.currency })}
        </p>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="settle-amount">
              {t.common.amount} ({entry.currency})
            </label>
            <input
              id="settle-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              onFocus={(event) => event.target.select()}
              autoFocus
              className={cn("field tnum text-xl font-semibold", lent ? "text-income" : "text-expense")}
            />
          </div>
          {/* Dated, because a repayment handed over last week shouldn't be
              recorded as today's. */}
          <div>
            <span className="label">{t.debts.repaymentDate}</span>
            <DateField value={paidOn} onChange={setPaidOn} variant="field" label={t.debts.repaymentDate} />
          </div>
        </div>

        <div>
          <EntryPickers
            data={{ ...data, accounts: data.accounts.filter((account) => account.type !== "card") }}
            kind={lent ? "income" : "expense"}
            account={{
              title: lent ? t.debts.paidInto : t.quickAdd.payment,
              value: accountId,
              onChange: (id) => setAccountId((current) => (current === id ? null : id)),
            }}
          />
          <p className="mt-2 text-xs text-muted">{accountId ? t.debts.recorded : t.debts.notRecorded}</p>
        </div>

        {error && <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>}

        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="btn-ghost flex-1">
            {t.common.cancel}
          </button>
          <button type="button" onClick={submit} disabled={pending} className="btn-primary flex-1">
            {pending ? t.common.saving : lent ? t.debts.theyRepaid : t.debts.payThem}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

/** Says who the money goes to: you pay them, or they have repaid you. */
export function SettleButton({
  entry,
  onSettle,
}: {
  entry: DebtRecord;
  onSettle: (entry: DebtRecord) => void;
}) {
  const { t } = useI18n();
  const lent = entry.direction === "lent";
  return (
    <button
      type="button"
      onClick={() => onSettle(entry)}
      className={cn(
        "shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition active:scale-95",
        lent
          ? "border-income/40 text-income hover:bg-income hover:text-white"
          : "border-expense/40 text-expense hover:bg-expense hover:text-white",
      )}
    >
      {lent ? t.debts.theyRepaid : t.debts.payThem}
    </button>
  );
}
