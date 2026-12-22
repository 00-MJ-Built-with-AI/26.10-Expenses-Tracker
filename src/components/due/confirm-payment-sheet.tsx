"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Sheet } from "@/components/ui/sheet";
import { DateField } from "@/components/ui/date-field";
import { EntryPickers } from "@/components/ui/entry-pickers";
import { usePickerData } from "@/components/quick-add/quick-add-provider";
import { confirmOccurrence, skipOccurrence } from "@/app/actions/occurrences";
import { useI18n } from "@/lib/i18n/provider";
import { paysFrom } from "@/lib/card";
import { displayName, displayTitle } from "@/lib/display";
import { parseAmount, toMajor } from "@/lib/money";
import { today } from "@/lib/dates";
import type { DueOccurrence } from "@/lib/queries";

/**
 * The confirm step exists because a recurring bill's real amount is only known
 * when it arrives. The estimate is pre-filled and selected, so a fixed bill is
 * still one tap, while a variable one is a quick correction.
 */
export function ConfirmPaymentSheet({
  occurrence,
  onClose,
}: {
  occurrence: DueOccurrence | null;
  onClose: () => void;
}) {
  const { t, locale, money } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const currency = occurrence?.plan.currency ?? "JOD";
  const [amount, setAmount] = useState(() =>
    occurrence ? String(toMajor(occurrence.plannedAmount, currency)) : "",
  );
  // Paying on the day you press the button, not the day it fell due — a bill
  // paid three days late left the account three days late.
  const [date, setDate] = useState(today());

  // On a card, the card isn't what pays: the money leaves the account behind it.
  const data = usePickerData();
  const on = occurrence?.account ?? occurrence?.plan.account ?? null;
  const card = data.accounts.find((account) => account.id === on?.id && account.type === "card") ?? null;
  const [payer, setPayer] = useState<string | null>(() => (on ? paysFrom(on.id, data.accounts) : null));

  if (!occurrence) return null;

  const minor = parseAmount(amount, currency) ?? 0;
  const estimated = occurrence.plan.amountMode === "variable";

  const submit = () => {
    if (pending) return;
    setError(null);
    if (minor <= 0) {
      setError(t.txn.amountRequired);
      return;
    }

    startTransition(async () => {
      const result = await confirmOccurrence({
        occurrenceId: occurrence.id,
        amount: minor,
        date,
        accountId: card ? payer : null,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  };

  const skip = () => {
    startTransition(async () => {
      const result = await skipOccurrence(occurrence.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  };

  return (
    <Sheet open onClose={onClose} title={t.due.confirmPayment} onConfirm={submit}>
      <div className="flex flex-col gap-4 p-4">
        <div>
          <div className="font-medium">{displayTitle(occurrence.plan, locale)}</div>
          <p className="text-sm text-muted">
            {estimated ? t.plans.variableHint : t.due.confirmBody}
          </p>
        </div>

        <div>
          <label className="label" htmlFor="confirm-amount">
            {estimated ? t.due.actualAmount : t.common.amount}
          </label>
          <div className="flex items-center gap-2">
            <input
              id="confirm-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              onFocus={(event) => event.target.select()}
              className="field tnum text-2xl font-semibold"
            />
            <span className="text-sm text-muted">{currency}</span>
          </div>
          {estimated && (
            <p className="mt-1 text-xs text-muted">
              {t.due.lastAmount(money(occurrence.plannedAmount, { currency }))}
            </p>
          )}
        </div>

        <div>
          <span className="label">{t.common.date}</span>
          <DateField value={date} onChange={setDate} variant="field" />
        </div>

        {card && (
          <div>
            <EntryPickers
              data={{ ...data, accounts: data.accounts.filter((account) => account.type !== "card") }}
              kind="expense"
              account={{ title: t.quickAdd.payment, value: payer, onChange: setPayer }}
            />
            {occurrence.plan.kind === "installment" && (
              <p className="mt-2 text-xs text-muted">
                {t.accounts.freesHint(money(minor, { currency }), displayName(card, locale))}
              </p>
            )}
          </div>
        )}

        {error && <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>}

        <div className="flex gap-2">
          <button type="button" onClick={skip} disabled={pending} className="btn-ghost flex-1">
            {t.due.skip}
          </button>
          <button type="button" onClick={submit} disabled={pending} className="btn-primary flex-1">
            {pending ? t.common.saving : t.due.markPaid}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
