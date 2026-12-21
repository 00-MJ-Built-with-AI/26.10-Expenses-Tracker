"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { DateField } from "@/components/ui/date-field";
import { EntryPickers } from "@/components/ui/entry-pickers";
import { EditScopeDialog } from "./edit-scope-dialog";
import { usePickerData } from "@/components/quick-add/quick-add-provider";
import { editPlanOccurrence } from "@/app/actions/plans";
import { useI18n } from "@/lib/i18n/provider";
import { displayTitle } from "@/lib/display";
import { parseAmount, toMajor } from "@/lib/money";
import type { EditScope } from "@/lib/enums";
import type { DueOccurrence } from "@/lib/queries";

export type EditableOccurrence = Pick<
  DueOccurrence,
  "id" | "dueDate" | "plannedAmount" | "overrideAccountId" | "overrideAreaId" | "overrideCategoryId" | "plan"
>;

/**
 * Edit one entry of a plan, then choose how far the change reaches. The scope
 * question comes AFTER the values are entered — asking first would make the
 * user decide before they know what they're changing.
 */
export function OccurrenceEditor({
  occurrence,
  showPast,
  onClose,
}: {
  occurrence: EditableOccurrence;
  showPast: boolean;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const data = usePickerData();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const { plan } = occurrence;

  const was = {
    accountId: occurrence.overrideAccountId ?? plan.account.id,
    areaId: occurrence.overrideAreaId ?? plan.area?.id ?? null,
    categoryId: occurrence.overrideCategoryId ?? plan.category?.id ?? null,
  };
  const [amount, setAmount] = useState(String(toMajor(occurrence.plannedAmount, plan.currency)));
  const [dueDate, setDueDate] = useState(occurrence.dueDate);
  const [accountId, setAccountId] = useState(was.accountId);
  const [areaId, setAreaId] = useState(was.areaId);
  const [categoryId, setCategoryId] = useState(was.categoryId);
  const [askScope, setAskScope] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const minor = parseAmount(amount, plan.currency) ?? 0;
  // Only what changed is sent. Sending everything would pin values this entry
  // is meant to go on inheriting from its plan.
  const shared = {
    ...(minor !== occurrence.plannedAmount ? { amount: minor } : {}),
    ...(accountId !== was.accountId ? { accountId } : {}),
    ...(areaId !== was.areaId ? { areaId } : {}),
    ...(categoryId !== was.categoryId ? { categoryId } : {}),
  };
  const moved = dueDate !== occurrence.dueDate;

  const apply = (scope: EditScope) => {
    startTransition(async () => {
      const result = await editPlanOccurrence({
        occurrenceId: occurrence.id,
        scope,
        fields: {
          ...shared,
          // One date can't sensibly be stamped across a series, and the server
          // strips it for any wider scope.
          ...(moved ? { dueDate } : {}),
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

  /** A date belongs to one entry, so moving it alone needs no scope question. */
  const save = () => {
    if (pending) return;
    if (minor <= 0) {
      setError(t.txn.amountRequired);
      return;
    }
    if (Object.keys(shared).length > 0) setAskScope(true);
    else if (moved) apply("this");
    else onClose();
  };

  return (
    <>
      <Sheet
        open={!askScope}
        onClose={onClose}
        title={displayTitle(plan, locale)}
        onConfirm={save}
        className="md:max-w-3xl"
      >
        <div className="flex flex-col gap-4 p-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="label" htmlFor="occ-amount">
                {t.common.amount} ({plan.currency})
              </label>
              <input
                id="occ-amount"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                onFocus={(event) => event.target.select()}
                className="field tnum py-1.5 text-xl font-semibold"
              />
            </div>
            <div>
              <span className="label">{t.common.date}</span>
              <DateField value={dueDate} onChange={setDueDate} variant="field" />
            </div>
          </div>

          <EntryPickers
            data={data}
            kind={plan.txType === "income" ? "income" : "expense"}
            category={{ value: categoryId, onChange: setCategoryId }}
            account={{ value: accountId, onChange: (id) => id && setAccountId(id) }}
            area={{ value: areaId, onChange: setAreaId }}
          />

          {error && <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>}

          <div className="flex flex-wrap gap-2">
            <Link href={`/plans/${plan.id}/edit`} className="btn-ghost flex-1 text-sm">
              <CalendarClock className="size-4" />
              {t.plans.openPlan}
            </Link>
            <button type="button" disabled={pending} onClick={save} className="btn-primary flex-1">
              {pending ? t.common.saving : t.common.save}
            </button>
          </div>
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
