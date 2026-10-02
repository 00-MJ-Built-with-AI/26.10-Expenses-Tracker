"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Check, Pencil, SlidersHorizontal, Trash2, X } from "lucide-react";

import { IconBadge } from "@/components/ui/icon";
import { Sheet } from "@/components/ui/sheet";
import { deleteTransaction, updateTransactionAmount } from "@/app/actions/transactions";
import { useI18n } from "@/lib/i18n/provider";
import { displayName, displayTitle } from "@/lib/display";
import { installmentLabel, installmentPosition } from "@/lib/installments";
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
  account: { name: string; nameAr: string | null; icon: string; color: string } | null;
  toAccount: { name: string; nameAr: string | null } | null;
  category: { name: string; nameAr: string | null; icon: string; color: string } | null;
  area: { name: string; nameAr: string | null; color: string } | null;
  attachments: Array<{ id: string; fileName: string; mimeType: string }>;
  plan: {
    title: string;
    titleAr: string | null;
    kind: string;
    count: number | null;
    downPayment: number | null;
  } | null;
  occurrence: { dueDate: string; seq: number } | null;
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

  const dueDate = transaction.occurrence?.dueDate;
  // Only worth saying when it isn't the day it was paid — otherwise it's noise.
  const paidLate = dueDate && dueDate !== transaction.date;

  const subtitle = isTransfer
    ? [t.txn.transfer, formatDate(transaction.date, "short")].join(" · ")
    : [
        paidLate ? t.txn.paidOn(formatDate(transaction.date, "short")) : formatDate(transaction.date, "short"),
        paidLate ? t.txn.dueOn(formatDate(dueDate, "short")) : null,
        transaction.plan?.kind === "installment" && transaction.occurrence
          ? installmentLabel(
              installmentPosition(
                transaction.occurrence.seq,
                transaction.plan.count,
                transaction.plan.downPayment,
              ),
              t,
            )
          : null,
        transaction.note,
        displayName(transaction.account, locale),
        displayName(transaction.area, locale),
      ]
        .filter(Boolean)
        .join(" · ");

  return (
    <>
      <div className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-surface2/60">
        <button
          type="button"
          onClick={() => onSelect?.(transaction.id)}
          className="flex min-w-0 flex-1 items-center gap-3 text-start"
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
            <IconBadge
              name={transaction.category?.icon ?? transaction.account?.icon}
              color={transaction.category?.color ?? transaction.account?.color}
            />
          )}

          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{title}</span>
            {subtitle && <span className="block truncate text-xs text-muted">{subtitle}</span>}
          </span>
        </button>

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
                if (event.key === "Escape") setEditing(false);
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
                isTransfer ? "text-muted" : isIncome ? "text-income" : "text-ink",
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
