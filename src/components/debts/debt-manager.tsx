"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CalendarArrowDown, Check, HandCoins, Plus, UserPlus } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { CardColumns } from "@/components/ui/columns";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { DateField } from "@/components/ui/date-field";
import { Grip, lifted, useSortable } from "@/components/ui/sortable";
import { EntryTags } from "@/components/ui/entry-tags";
import { DebtEditor, isSettled, outstandingOf, SettleButton, SettleSheet } from "./debt-sheets";
import { patchDebt, removePerson, savePerson } from "@/app/actions/debts";
import { sortDebtsByDate } from "@/app/actions/order";
import { useI18n } from "@/lib/i18n/provider";
import { isRowClick } from "@/lib/click";
import { relativeDays, today } from "@/lib/dates";
import { cn } from "@/lib/cn";
import type { DebtRecord } from "@/lib/queries";

export type PersonRecord = {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  /** 0 = never arranged. */
  sortOrder: number;
  entries: DebtRecord[];
};

/** Sorts after every real date: "no date agreed" can't be next. */
const NEVER = "9999-12-31";
const byDueDate = (a: DebtRecord, b: DebtRecord) =>
  (a.dueDate ?? NEVER).localeCompare(b.dueDate ?? NEVER) || a.date.localeCompare(b.date);

/** Your own order where there is one, then by date. */
const byPlace = (a: DebtRecord, b: DebtRecord) => a.sortOrder - b.sortOrder || byDueDate(a, b);

/** When this person next has something to pay or be paid. */
const nextDue = (person: PersonRecord) =>
  person.entries.filter((entry) => !isSettled(entry)).sort(byDueDate)[0]?.dueDate ?? NEVER;

/**
 * Debts, kept rather than netted.
 *
 * Two deliberate choices here:
 *
 *  1. The two directions stay apart. "They owe me 50 and I owe them 120" is
 *     two facts; collapsing it to "net 70" throws away both of them, and those
 *     are usually two separate arrangements with two separate dates.
 *  2. A repaid debt doesn't disappear. It moves into a settled list with the
 *     date it was paid back, because "did I ever pay Ahmad back, and when?" is
 *     a question you ask months later.
 *
 * People are ordered by whose next date comes first until you drag them into an
 * order of your own (one button goes back to dates), and anyone
 * with nothing outstanding drops to a section at the bottom.
 */
export function DebtManager({ people, cards }: { people: PersonRecord[]; cards: number }) {
  const { t, money } = useI18n();
  const [addingPerson, setAddingPerson] = useState(false);
  const [addingDebt, setAddingDebt] = useState<string | "any" | null>(null);
  const [editing, setEditing] = useState<DebtRecord | null>(null);
  const [settling, setSettling] = useState<DebtRecord | null>(null);

  const open = people.flatMap((person) => person.entries.filter((entry) => !isSettled(entry)));
  const owedToYou = open
    .filter((entry) => entry.direction === "lent")
    .reduce((sum, entry) => sum + outstandingOf(entry), 0);
  const youOwe = open
    .filter((entry) => entry.direction === "borrowed")
    .reduce((sum, entry) => sum + outstandingOf(entry), 0);

  const hasAnyone = people.length > 0;

  const isClear = (person: PersonRecord) => person.entries.every(isSettled);
  const owing = people
    .filter((person) => !isClear(person))
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder || nextDue(a).localeCompare(nextDue(b)) || a.name.localeCompare(b.name),
    );
  const clear = people.filter(isClear);
  const sort = useSortable("Person", owing.map((person) => person.id));
  const arranged = people.some((person) => person.sortOrder > 0 || person.entries.some((entry) => entry.sortOrder > 0));
  const [sorting, startSorting] = useTransition();

  const card = (person: PersonRecord, grip?: ReactNode) => (
    <PersonCard
      key={person.id}
      grip={grip}
      person={person}
      onAddDebt={() => setAddingDebt(person.id)}
      onEdit={setEditing}
      onSettle={setSettling}
    />
  );

  return (
    <>
      <CardColumns
        id="debts"
        count={cards}
        toolbar={
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <h1 className="text-xl font-semibold">{t.debts.title}</h1>
            <button type="button" onClick={() => setAddingPerson(true)} className="btn-ghost px-3 py-2 text-sm">
              <UserPlus className="size-4" />
              {t.debts.newPerson}
            </button>
            {hasAnyone && (
              <button type="button" onClick={() => setAddingDebt("any")} className="btn-primary px-3 py-2 text-sm">
                <Plus className="size-4" />
                {t.debts.newEntry}
              </button>
            )}
            {arranged && (
              <button
                type="button"
                disabled={sorting}
                onClick={() =>
                  startSorting(async () => {
                    await sortDebtsByDate();
                  })
                }
                className="btn-ghost px-3 py-2 text-sm"
              >
                <CalendarArrowDown className="size-4" />
                {t.debts.sortByDate}
              </button>
            )}
          </div>
        }
      >
        {hasAnyone && (
          <div className="grid grid-cols-2 gap-3">
            <TotalCard label={t.debts.youOweThem} value={money(youOwe)} tone="expense" />
            <TotalCard label={t.debts.theyOweYou} value={money(owedToYou)} tone="income" />
          </div>
        )}

        {!hasAnyone && (
          <div className="rounded-2xl border border-dashed border-line px-4 py-10 text-center">
            <p className="font-medium">{t.debts.empty}</p>
            <p className="mt-1 text-sm text-muted">{t.debts.emptyBody}</p>
          </div>
        )}

        <div className="card-columns">
          {sort.order.map((id) => {
            const person = owing.find((p) => p.id === id);
            return person ? (
              <div key={id} {...sort.item(id)} className={cn("rounded-2xl", lifted(sort, id))}>
                {card(person, <Grip sort={sort} id={id} />)}
              </div>
            ) : null;
          })}
        </div>

        {clear.length > 0 && (
          <CollapsibleSection title={t.debts.allClear} meta={String(clear.length)}>
            <div className="card-columns">{clear.map((person) => card(person))}</div>
          </CollapsibleSection>
        )}
      </CardColumns>

      {addingPerson && <PersonEditor onClose={() => setAddingPerson(false)} />}

      {addingDebt && (
        <DebtEditor
          initialPersonId={addingDebt === "any" ? null : addingDebt}
          onClose={() => setAddingDebt(null)}
        />
      )}

      {editing && (
        <DebtEditor
          key={editing.id}
          entry={editing}
          initialPersonId={editing.personId}
          onClose={() => setEditing(null)}
        />
      )}

      {settling && (
        <SettleSheet key={settling.id} entry={settling} onClose={() => setSettling(null)} />
      )}
    </>
  );
}

function TotalCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "income" | "expense";
}) {
  return (
    <div className="card p-3">
      <div className="text-xs text-muted">{label}</div>
      <div
        className={cn(
          "tnum text-lg font-semibold",
          tone === "income" ? "text-income" : "text-expense",
        )}
      >
        {value}
      </div>
    </div>
  );
}

function PersonCard({
  person,
  grip,
  onAddDebt,
  onEdit,
  onSettle,
}: {
  person: PersonRecord;
  grip?: ReactNode;
  onAddDebt: () => void;
  onEdit: (entry: DebtRecord) => void;
  onSettle: (entry: DebtRecord) => void;
}) {
  const { t, money } = useI18n();

  const open = person.entries.filter((entry) => !isSettled(entry));
  const settled = person.entries.filter(isSettled);

  const lent = open.filter((entry) => entry.direction === "lent").sort(byPlace);
  const borrowed = open.filter((entry) => entry.direction === "borrowed").sort(byPlace);

  const sum = (entries: DebtRecord[]) =>
    entries.reduce((total, entry) => total + outstandingOf(entry), 0);

  return (
    <section className="card p-3">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1">
          {grip}
          <span className="min-w-0 truncate font-medium">{person.name}</span>
        </span>
        <span className="flex shrink-0 items-baseline gap-2 text-sm">
          {lent.length > 0 && (
            <span className="tnum font-semibold text-income">+{money(sum(lent))}</span>
          )}
          {borrowed.length > 0 && (
            <span className="tnum font-semibold text-expense">−{money(sum(borrowed))}</span>
          )}
          {open.length === 0 && <span className="text-muted">{t.debts.nothingOpen}</span>}
        </span>
      </div>

      <div className="flex flex-col gap-3">
        {borrowed.length > 0 && (
          <DirectionGroup
            label={t.debts.borrowed}
            entries={borrowed}
            onEdit={onEdit}
            onSettle={onSettle}
          />
        )}
        {lent.length > 0 && (
          <DirectionGroup
            label={t.debts.lent}
            entries={lent}
            onEdit={onEdit}
            onSettle={onSettle}
          />
        )}

        {settled.length > 0 && (
          <CollapsibleSection
            title={t.debts.settled}
            meta={t.debts.settledCount(settled.length)}
            defaultOpen={false}
          >
            <div className="flex flex-col gap-1">
              {settled
                .slice()
                .sort((a, b) => (b.settledDate ?? b.date).localeCompare(a.settledDate ?? a.date))
                .map((entry) => (
                  <DebtRow key={entry.id} entry={entry} onEdit={onEdit} onSettle={onSettle} />
                ))}
            </div>
          </CollapsibleSection>
        )}
      </div>

      <div className="mt-2 flex gap-3">
        <button type="button" onClick={onAddDebt} className="text-xs text-accent">
          + {t.debts.newEntry}
        </button>
        <PersonDeleteButton personId={person.id} name={person.name} />
      </div>
    </section>
  );
}

function DirectionGroup({
  label,
  entries,
  onEdit,
  onSettle,
}: {
  label: string;
  entries: DebtRecord[];
  onEdit: (entry: DebtRecord) => void;
  onSettle: (entry: DebtRecord) => void;
}) {
  const sort = useSortable("DebtEntry", entries.map((entry) => entry.id));
  return (
    <div>
      <div className="px-1 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted">
        {label}
      </div>
      <div className="flex flex-col gap-1">
        {sort.order.map((id) => {
          const entry = entries.find((e) => e.id === id);
          return entry ? (
            <div key={id} {...sort.item(id)} className={cn("rounded-xl", lifted(sort, id))}>
              <DebtRow
                entry={entry}
                onEdit={onEdit}
                onSettle={onSettle}
                // Nothing to arrange when there's only one.
                grip={entries.length > 1 && <Grip sort={sort} id={id} />}
              />
            </div>
          ) : null;
        })}
      </div>
    </div>
  );
}

function DebtRow({
  entry,
  grip,
  onEdit,
  onSettle,
}: {
  entry: DebtRecord;
  grip?: ReactNode;
  onEdit: (entry: DebtRecord) => void;
  onSettle: (entry: DebtRecord) => void;
}) {
  const { t, money, date: formatDate } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const patch = (change: Parameters<typeof patchDebt>[1]) =>
    startTransition(async () => {
      await patchDebt(entry.id, change);
      router.refresh();
    });

  const outstanding = outstandingOf(entry);
  const settled = isSettled(entry);

  const offset = entry.dueDate ? relativeDays(entry.dueDate, today()) : null;
  const overdue = !settled && offset !== null && offset < 0;

  const timing =
    settled || offset === null
      ? null
      : offset < 0
        ? t.debts.overdueBy(Math.abs(offset))
        : offset === 0
          ? t.debts.dueTodayLabel
          : t.debts.dueInDays(offset);

  const amountShown = settled ? entry.amount : outstanding;

  return (
    <div
      onClick={(event) => isRowClick(event) && onEdit(entry)}
      className={cn(
        "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 transition hover:ring-1 hover:ring-accent/40",
        settled ? "bg-surface2/50" : overdue ? "bg-expense-soft" : "bg-surface2",
        pending && "opacity-60",
      )}
    >
      {grip}
      {settled ? (
        <Check className="size-4 shrink-0 text-income" />
      ) : (
        <HandCoins
          className={cn("size-4 shrink-0", entry.direction === "lent" ? "text-income" : "text-expense")}
        />
      )}

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <button
            type="button"
            onClick={() => onEdit(entry)}
            className={cn("min-w-0 max-w-full truncate text-start hover:text-accent", settled && "text-muted")}
          >
            {entry.note || (entry.direction === "lent" ? t.debts.lent : t.debts.borrowed)}
          </button>
          <EntryTags
            account={entry.account}
            area={entry.area}
            accountClearable
            onAccount={(accountId) => patch({ accountId })}
            onArea={(areaId) => patch({ areaId })}
            className="[&>button]:bg-surface"
          />
        </div>

        <div className="mt-0.5 text-[11px] text-muted">
          {/* Taken on, then whichever end-date applies: the day it was paid
              back, or the day it still has to be — which can be moved here. */}
          {`${t.debts.dateTaken} ${formatDate(entry.date, "medium")} · `}
          {settled ? (
            entry.settledDate && `${t.debts.paidBackOn} ${formatDate(entry.settledDate, "medium")}`
          ) : (
            <>
              {entry.dueDate && `${t.debts.dueBack} `}
              <DateField
                value={entry.dueDate}
                onChange={(dueDate) => patch({ dueDate })}
                variant="inline"
                label={t.debts.dueBack}
                placeholder={t.debts.noDueDate}
              />
            </>
          )}
        </div>

        {!settled && entry.settledAmount > 0 && (
          <div className="text-[11px] text-muted">
            {t.debts.remainingOf(
              money(outstanding, { currency: entry.currency, showCurrency: false }),
              money(entry.amount, { currency: entry.currency, showCurrency: false }),
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 text-end">
        <div
          className={cn(
            "tnum text-sm font-semibold",
            settled ? "text-muted line-through" : entry.direction === "lent" ? "text-income" : "text-expense",
          )}
        >
          {money(amountShown, { currency: entry.currency, showCurrency: false })}
        </div>
        {timing && <div className={cn("text-[10px]", overdue ? "text-expense" : "text-muted")}>{timing}</div>}
        {settled && <div className="text-[10px] text-income">{t.debts.paid}</div>}
      </div>

      {!settled && <SettleButton entry={entry} onSettle={onSettle} />}
    </div>
  );
}

function PersonDeleteButton({ personId, name }: { personId: string; name: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);

  const remove = () =>
    startTransition(async () => {
      await removePerson(personId);
      router.refresh();
      setConfirming(false);
    });

  return (
    <>
      <button type="button" onClick={() => setConfirming(true)} className="text-xs text-muted">
        {t.common.delete}
      </button>

      <Sheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t.common.delete}
        onConfirm={remove}
      >
        <div className="flex flex-col gap-4 p-4">
          <p className="text-sm text-muted">{t.txn.deleteConfirmBody}</p>
          <p className="rounded-xl bg-surface2 px-3 py-2.5 text-sm font-medium">{name}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setConfirming(false)} className="btn-ghost flex-1">
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={remove}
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
    if (pending) return;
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
    <Sheet open onClose={onClose} title={t.debts.newPerson} onConfirm={save}>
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
