"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil, SkipForward, Trash2, Undo2 } from "lucide-react";

import { EditScopeDialog } from "./edit-scope-dialog";
import { OccurrenceEditor } from "./occurrence-editor";
import { usePickerData } from "@/components/quick-add/quick-add-provider";
import { ConfirmPaymentSheet } from "@/components/due/confirm-payment-sheet";
import { deletePlanOccurrence } from "@/app/actions/plans";
import { unpayOccurrence, unskipOccurrence } from "@/app/actions/occurrences";
import { useI18n } from "@/lib/i18n/provider";
import { isRowClick } from "@/lib/click";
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
  overrideAccountId: string | null;
  overrideAreaId: string | null;
  overrideCategoryId: string | null;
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
  const { accounts } = usePickerData();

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
        {occurrences.map((occurrence, index) => {
          const paid = occurrence.status === "paid";
          const skipped = occurrence.status === "skipped";

          return (
            <div
              key={occurrence.id}
              onClick={(event) => isRowClick(event) && setEditing(occurrence)}
              className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-surface2/60 lg:py-1.5"
            >
              <span
                className={cn(
                  "tnum flex size-8 shrink-0 items-center justify-center rounded-full text-xs",
                  paid ? "bg-income-soft text-income" : skipped ? "bg-surface2 text-muted" : "bg-surface2 text-ink",
                )}
              >
                {paid ? <Check className="size-4" /> : index + 1}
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
          occurrence={{ ...editing, plan }}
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
              // One month can sit on another card than its plan.
              account: accounts.find((account) => account.id === paying.overrideAccountId) ?? null,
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
