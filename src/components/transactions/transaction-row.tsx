"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Check, Pencil, SlidersHorizontal, Trash2, X } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { DateField } from "@/components/ui/date-field";
import { CategoryTag, EntryTags } from "@/components/ui/entry-tags";
import {
  deleteTransaction,
  setTransactionTags,
  updateTransactionAmount,
  updateTransactionDate,
} from "@/app/actions/transactions";
import { useI18n } from "@/lib/i18n/provider";
import { displayName, displayTitle } from "@/lib/display";
import { installmentLabel, installmentPosition } from "@/lib/installments";
import { isRowClick } from "@/lib/click";
import { parseAmount, toMajor } from "@/lib/money";
import { cn } from "@/lib/cn";

export type TransactionRowData = {
  id: string;
  type: string;
  amount: number;
  currency: string;
  date: string;
  note: string | null;
  payee: string | null;
  accountId: string;
  toAccountId: string | null;
  areaId: string | null;
  categoryId: string | null;
  /** Set when this came from a recurring bill or an installment. */
  planId: string | null;
  account: { id: string; name: string; nameAr: string | null; shortName: string | null; icon: string; color: string; type: string } | null;
  toAccount: { name: string; nameAr: string | null; shortName: string | null } | null;
  category: { id: string; name: string; nameAr: string | null; icon: string; color: string } | null;
  area: { id: string; name: string; nameAr: string | null; color: string } | null;
  attachments: Array<{ id: string; fileName: string; mimeType: string }>;
  plan: {
    title: string;
    titleAr: string | null;
    kind: string;
    count: number | null;
    downPayment: number | null;
    account: { id: string; name: string; nameAr: string | null; shortName: string | null; type: string };
  } | null;
  occurrence: { dueDate: string; place: number | null } | null;
};

export function TransactionRow({
  transaction,
  onSelect,
}: {
  transaction: TransactionRowData;
  onSelect?: (id: string) => void;
}) {
  const { t, locale, money, date: formatDate } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const isTransfer = transaction.type === "transfer";
  const isIncome = transaction.type === "income" || transaction.type === "adjustment";

  // Select the whole amount on open, so typing replaces it instead of appending.
  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const beginEdit = () => {
    setDraft(String(toMajor(transaction.amount, transaction.currency)));
    setError(false);
    setEditing(true);
  };

  const commit = () => {
    const minor = parseAmount(draft, transaction.currency);
    if (!minor || minor <= 0) {
      setError(true);
      inputRef.current?.focus();
      return;
    }

    startTransition(async () => {
      const result = await updateTransactionAmount(transaction.id, minor);
      if (!result.ok) {
        setError(true);
        return;
      }
      setEditing(false);
      router.refresh();
    });
  };

  const tag = (fields: { accountId?: string; areaId?: string | null; categoryId?: string | null }) =>
    startTransition(async () => {
      await setTransactionTags(transaction.id, fields);
      router.refresh();
    });

  const remove = () => {
    startTransition(async () => {
      await deleteTransaction(transaction.id);
      setConfirmDelete(false);
      router.refresh();
    });
  };

  /*
   * A plan's name beats the category: "Piano" says far more than "Shopping",
   * and until now an installment payment with no payee or category fell all the
   * way through to the generic word "Expense".
   */
  const title = isTransfer
    ? `${displayName(transaction.account, locale)} → ${displayName(transaction.toAccount, locale)}`
    : transaction.payee ||
      displayTitle(transaction.plan, locale) ||
      displayName(transaction.category, locale) ||
      (transaction.type === "income" ? t.txn.income : t.txn.expense);

  // An installment on a card, paid from the bank: say which card it freed up.
  const freed =
    transaction.plan?.kind === "installment" &&
    transaction.plan.account.type === "card" &&
    transaction.account?.type !== "card"
      ? transaction.plan.account
      : null;

  const dueDate = transaction.occurrence?.dueDate;
  // Only worth saying when it isn't the day it was paid — otherwise it's noise.
  const paidLate = dueDate && dueDate !== transaction.date;

  const moveToDate = (next: string) =>
    startTransition(async () => {
      await updateTransactionDate(transaction.id, next);
      router.refresh();
    });

  /*
   * The date is the control. Tapping the date already on screen opens the
   * calendar there and then — going via the full editor sheet to move a
   * receipt back a day was three taps for a one-field change.
   */
  const dateControl = (
    <DateField
      key="date"
      value={transaction.date}
      onChange={moveToDate}
      variant="inline"
      label={t.common.date}
    />
  );

  // "Paid" only earns its place when the payment landed on a different day
  // from the one it was due, since the due date is then shown beside it.
  const subtitleParts: React.ReactNode[] = [
    isTransfer ? t.txn.transfer : paidLate ? t.txn.paidLabel : null,
    dateControl,
    paidLate ? t.txn.dueOn(formatDate(dueDate, "short")) : null,
    transaction.plan?.kind === "installment" && transaction.occurrence?.place
      ? installmentLabel(
          installmentPosition(
            transaction.occurrence.place,
            transaction.plan.count,
            transaction.plan.downPayment,
          ),
          t,
        )
      : null,
    freed ? t.accounts.frees(displayName(freed, locale)) : null,
    isTransfer ? null : transaction.note,
  ].filter(Boolean);

  return (
    <>
      <div
        onClick={(event) => isRowClick(event) && onSelect?.(transaction.id)}
        className={cn(
          "flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-surface2/60 lg:py-1.5",
          onSelect && "cursor-pointer",
          pending && "opacity-60",
        )}
      >
        {isTransfer ? (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
            <ArrowLeftRight className="size-5 flip-rtl" />
          </span>
        ) : transaction.type === "adjustment" ? (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warn-soft text-warn">
            <SlidersHorizontal className="size-5" />
          </span>
        ) : (
          <CategoryTag
            category={transaction.category}
            fallback={transaction.account}
            kind={isIncome ? "income" : "expense"}
            onPick={(categoryId) => tag({ categoryId })}
          />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
            <button
              type="button"
              onClick={() => onSelect?.(transaction.id)}
              className="min-w-0 max-w-full truncate text-start font-medium hover:text-accent"
            >
              {title}
            </button>
            {/* A transfer already names both of its accounts. */}
            {!isTransfer && (
              <EntryTags
                account={transaction.account}
                area={transaction.area}
                category={transaction.category}
                kind={isIncome ? "income" : "expense"}
                onCategory={(categoryId) => tag({ categoryId })}
                moneyOnly={transaction.planId !== null}
                onAccount={(id) => id && tag({ accountId: id })}
                onArea={(areaId) => tag({ areaId })}
              />
            )}
          </div>
          <div className="truncate text-xs text-muted">
            {subtitleParts.map((part, index) => (
              <span key={index}>
                {index > 0 && <span className="mx-1 opacity-60">·</span>}
                {part}
              </span>
            ))}
          </div>
        </div>

        {editing ? (
          <div className="flex shrink-0 items-center gap-1">
            <input
              ref={inputRef}
              inputMode="decimal"
              value={draft}
              disabled={pending}
              onChange={(event) => {
                setDraft(event.target.value);
                setError(false);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") commit();
                if (event.key === "Escape") {
                  // Only this field closes, not the screen it's on.
                  event.preventDefault();
                  event.stopPropagation();
                  setEditing(false);
                }
              }}
              aria-label={t.common.amount}
              className={cn(
                "field tnum w-28 px-2 py-1.5 text-end font-semibold",
                error && "border-expense focus:border-expense focus:ring-expense/25",
              )}
            />
            <IconButton label={t.common.save} onClick={commit} disabled={pending}>
              <Check className="size-4 text-income" />
            </IconButton>
            <IconButton label={t.common.cancel} onClick={() => setEditing(false)}>
              <X className="size-4 text-muted" />
            </IconButton>
          </div>
        ) : (
          <>
            <span
              className={cn(
                "tnum shrink-0 font-semibold",
                isTransfer ? "text-muted" : isIncome ? "text-income" : "text-expense",
              )}
            >
              {isTransfer ? "" : isIncome ? "+" : "−"}
              {money(transaction.amount, { currency: transaction.currency, showCurrency: false })}
            </span>

            <div className="flex shrink-0 items-center gap-0.5">
              <IconButton label={t.common.edit} onClick={beginEdit}>
                <Pencil className="size-4 text-muted" />
              </IconButton>
              <IconButton label={t.common.delete} onClick={() => setConfirmDelete(true)}>
                <Trash2 className="size-4 text-expense" />
              </IconButton>
            </div>
          </>
        )}
      </div>

      <Sheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t.txn.deleteConfirm}
        onConfirm={remove}
      >
        <div className="flex flex-col gap-4 p-4">
          <p className="text-sm text-muted">{t.txn.deleteConfirmBody}</p>

          <div className="flex items-center gap-3 rounded-xl bg-surface2 px-3 py-2.5">
            <span className="min-w-0 flex-1 truncate text-sm">{title}</span>
            <span className="tnum shrink-0 font-semibold">
              {money(transaction.amount, { currency: transaction.currency })}
            </span>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="btn-ghost flex-1"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={remove}
              disabled={pending}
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

function IconButton({
  children,
  label,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="rounded-lg p-2 transition hover:bg-surface2 active:scale-95 disabled:opacity-40"
    >
      {children}
    </button>
  );
}
