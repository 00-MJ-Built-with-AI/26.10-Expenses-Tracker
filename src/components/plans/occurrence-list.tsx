"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil, SkipForward, Trash2, Undo2 } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { DateField } from "@/components/ui/date-field";
import { EditScopeDialog } from "./edit-scope-dialog";
import { ConfirmPaymentSheet } from "@/components/due/confirm-payment-sheet";
import { deletePlanOccurrence, editPlanOccurrence } from "@/app/actions/plans";
import { unpayOccurrence, unskipOccurrence } from "@/app/actions/occurrences";
import { useI18n } from "@/lib/i18n/provider";
import { parseAmount, toMajor } from "@/lib/money";
import { cn } from "@/lib/cn";
import type { EditScope } from "@/lib/enums";
import type { DueOccurrence } from "@/lib/queries";

export type OccurrenceRow = {
  id: string;
  seq: number;
  dueDate: string;
  plannedAmount: number;
  status: string;
  isException: boolean;
};

/**
 * Every occurrence of a plan, past and future. Editing or deleting any of them
 * asks which ones the change should apply to — the whole point of separating
 * plans from the transactions they generate.
 */
export function OccurrenceList({
  occurrences,
  plan,
}: {
  occurrences: OccurrenceRow[];
  plan: DueOccurrence["plan"] & { id: string };
}) {
  const { t, money, date: formatDate } = useI18n();
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [editing, setEditing] = useState<OccurrenceRow | null>(null);
  const [paying, setPaying] = useState<OccurrenceRow | null>(null);
  const [pendingDelete, setPendingDelete] = useState<OccurrenceRow | null>(null);

  const isFirst = (occurrence: OccurrenceRow) =>
    occurrences.every((other) => other.dueDate >= occurrence.dueDate);

  const runDelete = (occurrence: OccurrenceRow, scope: EditScope) => {
    startTransition(async () => {
      await deletePlanOccurrence({ occurrenceId: occurrence.id, scope });
      router.refresh();
    });
  };

  return (
    <>
      <div className="card divide-y divide-line/60 p-1">
        {occurrences.map((occurrence) => {
          const paid = occurrence.status === "paid";
          const skipped = occurrence.status === "skipped";

          return (
            <div key={occurrence.id} className="flex items-center gap-3 px-2 py-2.5">
              <span
                className={cn(
                  "tnum flex size-8 shrink-0 items-center justify-center rounded-full text-xs",
                  paid ? "bg-income-soft text-income" : skipped ? "bg-surface2 text-muted" : "bg-surface2 text-ink",
                )}
              >
                {paid ? <Check className="size-4" /> : occurrence.seq}
              </span>

              <div className="min-w-0 flex-1">
                <div className={cn("truncate text-sm", skipped && "text-muted line-through")}>
                  {formatDate(occurrence.dueDate, "medium")}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-muted">
                  {paid && <span className="text-income">{t.due.paid}</span>}
                  {skipped && <span>{t.due.skipped}</span>}
                  {occurrence.isException && <span className="text-warn">•</span>}
                </div>
              </div>

              <span className={cn("tnum shrink-0 font-medium", skipped && "text-muted line-through")}>
                {money(occurrence.plannedAmount, { currency: plan.currency, showCurrency: false })}
              </span>

              <div className="flex shrink-0 items-center gap-0.5">
                {!paid && !skipped && (
                  <IconButton label={t.due.markPaid} onClick={() => setPaying(occurrence)}>
                    <Check className="size-4 text-income" />
                  </IconButton>
                )}
                {paid && (
                  <IconButton
                    label={t.due.unpay}
                    onClick={() =>
                      startTransition(async () => {
                        await unpayOccurrence(occurrence.id);
                        router.refresh();
                      })
                    }
                  >
                    <Undo2 className="size-4 text-muted" />
                  </IconButton>
                )}
                {skipped && (
                  <IconButton
                    label={t.common.edit}
                    onClick={() =>
                      startTransition(async () => {
                        await unskipOccurrence(occurrence.id);
                        router.refresh();
                      })
                    }
                  >
                    <SkipForward className="size-4 text-muted" />
                  </IconButton>
                )}
                <IconButton label={t.common.edit} onClick={() => setEditing(occurrence)}>
                  <Pencil className="size-4 text-muted" />
                </IconButton>
                <IconButton label={t.common.delete} onClick={() => setPendingDelete(occurrence)}>
                  <Trash2 className="size-4 text-expense" />
                </IconButton>
              </div>
            </div>
          );
        })}
      </div>

      {editing && (
        <OccurrenceEditor
          key={editing.id}
          occurrence={editing}
          currency={plan.currency}
          showPast={!isFirst(editing)}
          onClose={() => setEditing(null)}
        />
      )}

      {paying && (
        <ConfirmPaymentSheet
          key={paying.id}
          occurrence={
            {
              id: paying.id,
              seq: paying.seq,
              dueDate: paying.dueDate,
              plannedAmount: paying.plannedAmount,
              plan,
            } as DueOccurrence
          }
          onClose={() => setPaying(null)}
        />
      )}

      <EditScopeDialog
        open={pendingDelete !== null}
        mode="delete"
        showPast={pendingDelete ? !isFirst(pendingDelete) : true}
        onClose={() => setPendingDelete(null)}
        onChoose={(scope) => {
          if (pendingDelete) runDelete(pendingDelete, scope);
          setPendingDelete(null);
        }}
      />
    </>
  );
}

/**
 * Edit one occurrence's amount, then choose how far the change reaches. The
 * scope question comes AFTER the values are entered — asking first would make
 * the user decide before they know what they're changing.
 */
function OccurrenceEditor({
  occurrence,
  currency,
  showPast,
  onClose,
}: {
  occurrence: OccurrenceRow;
  currency: string;
  showPast: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [amount, setAmount] = useState(String(toMajor(occurrence.plannedAmount, currency)));
  const [dueDate, setDueDate] = useState(occurrence.dueDate);
  const [askScope, setAskScope] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amountChanged = (parseAmount(amount, currency) ?? 0) !== occurrence.plannedAmount;
  const dateChanged = dueDate !== occurrence.dueDate;

  const apply = (scope: EditScope) => {
    const minor = parseAmount(amount, currency) ?? 0;
    if (minor <= 0) {
      setError(t.txn.amountRequired);
      return;
    }

    startTransition(async () => {
      const result = await editPlanOccurrence({
        occurrenceId: occurrence.id,
        scope,
        fields: {
          amount: minor,
          // Only ever sent with the `this` scope — one date can't sensibly be
          // stamped across a series, and the server strips it otherwise.
          ...(dateChanged ? { dueDate } : {}),
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  };

  /**
   * A date belongs to one entry, so moving it needs no scope question. The
   * dialog is only worth asking when the amount changed — that's the part that
   * could reasonably apply to the whole series.
   */
  const save = () => {
    if (amountChanged) {
      setAskScope(true);
      return;
    }
    apply("this");
  };

  return (
    <>
      <Sheet open={!askScope} onClose={onClose} title={t.common.edit}>
        <div className="flex flex-col gap-4 p-4">
          <div>
            <label className="label" htmlFor="occ-amount">
              {t.common.amount}
            </label>
            <div className="flex items-center gap-2">
              <input
                id="occ-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                onFocus={(event) => event.target.select()}
                className="field tnum text-2xl font-semibold"
              />
              <span className="text-sm text-muted">{currency}</span>
            </div>
          </div>

          <div>
            <span className="label">{t.common.date}</span>
            <DateField value={dueDate} onChange={setDueDate} variant="field" />
          </div>

          {error && (
            <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>
          )}

          <button type="button" disabled={pending} onClick={save} className="btn-primary">
            {t.common.save}
          </button>
        </div>
      </Sheet>

      <EditScopeDialog
        open={askScope}
        showPast={showPast}
        onClose={() => setAskScope(false)}
        onChoose={apply}
      />
    </>
  );
}

function IconButton({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="rounded-lg p-2 transition active:bg-surface2"
    >
      {children}
    </button>
  );
}
