"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HandCoins, Plus, Trash2, UserPlus } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { OptionPicker, type Option } from "@/components/ui/option-picker";
import { removeDebt, removePerson, saveDebt, savePerson, settleDebt } from "@/app/actions/debts";
import { useI18n } from "@/lib/i18n/provider";
import { parseAmount, toMajor } from "@/lib/money";
import { today } from "@/lib/dates";
import { cn } from "@/lib/cn";

export type DebtEntryRecord = {
  id: string;
  direction: string;
  amount: number;
  settledAmount: number;
  currency: string;
  date: string;
  note: string | null;
};

export type PersonRecord = {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  entries: DebtEntryRecord[];
};

/**
 * Debts are grouped by person and netted, because "does Ahmad owe me or do I
 * owe Ahmad" is the question — not a chronological ledger of every loan.
 */
export function DebtManager({ people }: { people: PersonRecord[] }) {
  const { t, money } = useI18n();
  const [addingPerson, setAddingPerson] = useState(false);
  const [addingDebt, setAddingDebt] = useState<string | "any" | null>(null);
  const [settling, setSettling] = useState<DebtEntryRecord | null>(null);

  const outstanding = (entry: DebtEntryRecord) => entry.amount - entry.settledAmount;

  const netFor = (person: PersonRecord) =>
    person.entries.reduce(
      (sum, entry) => sum + (entry.direction === "lent" ? outstanding(entry) : -outstanding(entry)),
      0,
    );

  const totalNet = people.reduce((sum, person) => sum + netFor(person), 0);
  const hasAnyone = people.length > 0;

  return (
    <>
      <div className="flex flex-col gap-4">
        {hasAnyone && (
          <div className="card flex items-baseline justify-between p-3">
            <span className="text-sm text-muted">
              {totalNet >= 0 ? t.debts.netOwedToYou : t.debts.netYouOwe}
            </span>
            <span
              className={cn("tnum text-lg font-semibold", totalNet >= 0 ? "text-income" : "text-expense")}
            >
              {money(Math.abs(totalNet))}
            </span>
          </div>
        )}

        <div className="flex gap-2">
          <button type="button" onClick={() => setAddingPerson(true)} className="btn-ghost flex-1 text-sm">
            <UserPlus className="size-4" />
            {t.debts.newPerson}
          </button>
          {hasAnyone && (
            <button
              type="button"
              onClick={() => setAddingDebt("any")}
              className="btn-primary flex-1 text-sm"
            >
              <Plus className="size-4" />
              {t.debts.newEntry}
            </button>
          )}
        </div>

        {!hasAnyone && (
          <div className="rounded-2xl border border-dashed border-line px-4 py-10 text-center">
            <p className="font-medium">{t.debts.empty}</p>
            <p className="mt-1 text-sm text-muted">{t.debts.emptyBody}</p>
          </div>
        )}

        {people.map((person) => {
          const net = netFor(person);
          const open = person.entries.filter((entry) => outstanding(entry) > 0);

          return (
            <section key={person.id} className="card p-3">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate font-medium">{person.name}</span>
                <span
                  className={cn(
                    "tnum shrink-0 font-semibold",
                    net === 0 ? "text-muted" : net > 0 ? "text-income" : "text-expense",
                  )}
                >
                  {net === 0 ? t.debts.settled : money(Math.abs(net))}
                </span>
              </div>

              {open.length === 0 ? (
                <p className="py-2 text-xs text-muted">{t.debts.settled}</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {open.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setSettling(entry)}
                      className="flex items-center gap-3 rounded-xl bg-surface2 px-3 py-2 text-start"
                    >
                      <HandCoins
                        className={cn(
                          "size-4 shrink-0",
                          entry.direction === "lent" ? "text-income" : "text-expense",
                        )}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">
                          {entry.direction === "lent" ? t.debts.lent : t.debts.borrowed}
                          {entry.note ? ` · ${entry.note}` : ""}
                        </span>
                        {entry.settledAmount > 0 && (
                          <span className="block text-[11px] text-muted">
                            {t.debts.remainingOf(
                              money(outstanding(entry), { currency: entry.currency, showCurrency: false }),
                              money(entry.amount, { currency: entry.currency, showCurrency: false }),
                            )}
                          </span>
                        )}
                      </span>
                      <span className="tnum shrink-0 text-sm font-medium">
                        {money(outstanding(entry), { currency: entry.currency, showCurrency: false })}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setAddingDebt(person.id)}
                  className="text-xs text-accent"
                >
                  + {t.debts.newEntry}
                </button>
                <PersonDeleteButton personId={person.id} />
              </div>
            </section>
          );
        })}
      </div>

      {addingPerson && <PersonEditor onClose={() => setAddingPerson(false)} />}

      {addingDebt && (
        <DebtEditor
          people={people}
          initialPersonId={addingDebt === "any" ? (people[0]?.id ?? null) : addingDebt}
          onClose={() => setAddingDebt(null)}
        />
      )}

      {settling && <SettleSheet entry={settling} onClose={() => setSettling(null)} />}
    </>
  );
}

function PersonDeleteButton({ personId }: { personId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <button type="button" onClick={() => setConfirming(true)} className="text-xs text-muted">
        {t.common.delete}
      </button>

      <Sheet open={confirming} onClose={() => setConfirming(false)} title={t.common.delete}>
        <div className="flex flex-col gap-4 p-4">
          <p className="text-sm text-muted">{t.txn.deleteConfirmBody}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setConfirming(false)} className="btn-ghost flex-1">
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  await removePerson(personId);
                  router.refresh();
                  setConfirming(false);
                })
              }
              className="btn flex-1 bg-expense text-white"
            >
              {t.common.delete}
            </button>
          </div>
        </div>
      </Sheet>
    </>
  );
}

function PersonEditor({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    if (!name.trim()) {
      setError(t.validation.required);
      return;
    }
    startTransition(async () => {
      const result = await savePerson(null, { name: name.trim(), phone: phone.trim() || null });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  };

  return (
    <Sheet open onClose={onClose} title={t.debts.newPerson}>
      <div className="flex flex-col gap-4 p-4">
        <div>
          <label className="label" htmlFor="person-name">
            {t.common.name}
          </label>
          <input
            id="person-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="field"
            autoFocus
          />
        </div>
        <div>
          <label className="label" htmlFor="person-phone">
            {t.common.optional}
          </label>
          <input
            id="person-phone"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            inputMode="tel"
            className="field"
          />
        </div>

        {error && <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>}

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

function DebtEditor({
  people,
  initialPersonId,
  onClose,
}: {
  people: PersonRecord[];
  initialPersonId: string | null;
  onClose: () => void;
}) {
  const { t, currency } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [showPicker, setShowPicker] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [personId, setPersonId] = useState<string | null>(initialPersonId);
  const [direction, setDirection] = useState<"lent" | "borrowed">("lent");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");

  const person = people.find((p) => p.id === personId) ?? null;
  const options: Option[] = people.map((p) => ({ id: p.id, label: p.name }));

  const save = () => {
    setError(null);
    const minor = parseAmount(amount, currency) ?? 0;
    if (!personId) {
      setError(t.validation.required);
      return;
    }
    if (minor <= 0) {
      setError(t.txn.amountRequired);
      return;
    }

    startTransition(async () => {
      const result = await saveDebt(null, {
        personId,
        direction,
        amount: minor,
        date,
        note: note.trim() || null,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  };

  return (
    <>
      <Sheet open={!showPicker} onClose={onClose} title={t.debts.newEntry}>
        <div className="flex flex-col gap-4 p-4">
          <button
            type="button"
            onClick={() => setShowPicker(true)}
            className={cn("chip self-start", person ? "chip-active" : "border-dashed text-muted")}
          >
            {person?.name ?? t.debts.newPerson}
          </button>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface2 p-1">
            {(["lent", "borrowed"] as const).map((value) => (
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
                className="field tnum text-2xl font-semibold"
                autoFocus
              />
              <span className="text-sm text-muted">{currency}</span>
            </div>
          </div>

          <div>
            <label className="label" htmlFor="debt-date">
              {t.common.date}
            </label>
            <input
              id="debt-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="field"
            />
          </div>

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

          {error && <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>}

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

      <OptionPicker
        open={showPicker}
        onClose={() => setShowPicker(false)}
        title={t.debts.newPerson}
        options={options}
        selectedId={personId}
        onSelect={setPersonId}
      />
    </>
  );
}

function SettleSheet({ entry, onClose }: { entry: DebtEntryRecord; onClose: () => void }) {
  const { t, money } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const outstanding = entry.amount - entry.settledAmount;
  const [amount, setAmount] = useState(String(toMajor(outstanding, entry.currency)));
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    setError(null);
    const minor = parseAmount(amount, entry.currency) ?? 0;
    if (minor <= 0) {
      setError(t.txn.amountRequired);
      return;
    }

    startTransition(async () => {
      const result = await settleDebt(entry.id, minor);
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
      title={t.debts.settle}
      action={
        <button
          type="button"
          aria-label={t.common.delete}
          onClick={() =>
            startTransition(async () => {
              await removeDebt(entry.id);
              router.refresh();
              onClose();
            })
          }
          className="rounded-lg p-2 text-expense transition active:bg-surface2"
        >
          <Trash2 className="size-5" />
        </button>
      }
    >
      <div className="flex flex-col gap-4 p-4">
        <p className="text-sm text-muted">
          {t.debts.outstanding}: {money(outstanding, { currency: entry.currency })}
        </p>

        <div>
          <label className="label" htmlFor="settle-amount">
            {t.debts.repayAmount}
          </label>
          <div className="flex items-center gap-2">
            <input
              id="settle-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              onFocus={(event) => event.target.select()}
              className="field tnum text-2xl font-semibold"
            />
            <span className="text-sm text-muted">{entry.currency}</span>
          </div>
        </div>

        {error && <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>}

        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="btn-ghost flex-1">
            {t.common.cancel}
          </button>
          <button type="button" onClick={submit} disabled={pending} className="btn-primary flex-1">
            {pending ? t.common.saving : t.common.confirm}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
