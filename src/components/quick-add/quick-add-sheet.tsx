"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { DateField } from "@/components/ui/date-field";
import { Numpad, useAmountKeys } from "@/components/ui/numpad";
import { EntryPickers } from "@/components/ui/entry-pickers";
import { IconBadge } from "@/components/ui/icon";
import { createTransaction } from "@/app/actions/transactions";
import { noteTemplateUsed } from "@/app/actions/templates";
import { useI18n } from "@/lib/i18n/provider";
import { displayTitle } from "@/lib/display";
import { parseAmount, decimalsFor, toMajor } from "@/lib/money";
import { today } from "@/lib/dates";
import { cn } from "@/lib/cn";
import type { PickerData } from "@/lib/queries";

type TxType = "expense" | "income" | "transfer";

export function QuickAddSheet({
  open,
  onClose,
  data,
  initialType = "expense",
  initialAccountId,
}: {
  open: boolean;
  onClose: () => void;
  data: PickerData;
  initialType?: TxType;
  /** Set when adding from an account's own screen. */
  initialAccountId?: string;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const [type, setType] = useState<TxType>(initialType);
  const [raw, setRaw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);

  const defaults = type === "income" ? data.defaults.income : data.defaults.expense;
  const [accountId, setAccountId] = useState<string | null>(initialAccountId ?? defaults.accountId);
  const [toAccountId, setToAccountId] = useState<string | null>(null);
  const [areaId, setAreaId] = useState<string | null>(defaults.areaId);
  const [categoryId, setCategoryId] = useState<string | null>(defaults.categoryId);
  const [date, setDate] = useState(today());
  const [payee, setPayee] = useState("");
  const [note, setNote] = useState("");

  const account = data.accounts.find((a) => a.id === accountId) ?? null;
  const currency = account?.currency ?? "JOD";
  const minor = parseAmount(raw, currency) ?? 0;

  /**
   * A template fills in everything it knows and leaves the rest alone. The
   * amount is only overwritten when the template carries one and nothing has
   * been typed yet — retyping over a half-entered figure would be infuriating.
   */
  const applyTemplate = (template: PickerData["templates"][number]) => {
    if (template.amount && raw === "") setRaw(String(toMajor(template.amount, currency)));
    if (template.accountId) setAccountId(template.accountId);
    if (template.areaId) setAreaId(template.areaId);
    if (template.categoryId) setCategoryId(template.categoryId);
    if (template.note) setNote(template.note);
    void noteTemplateUsed(template.id);
  };

  const switchType = (next: TxType) => {
    setType(next);
    setError(null);
    if (next === "transfer") {
      setCategoryId(null);
      setAreaId(null);
    } else {
      const nextDefaults = next === "income" ? data.defaults.income : data.defaults.expense;
      setAreaId((current) => current ?? nextDefaults.areaId);
      setCategoryId(null);
    }
  };

  const save = (addAnother: boolean) => {
    if (pending) return;
    setError(null);

    if (minor <= 0) {
      setError(t.txn.amountRequired);
      return;
    }
    if (!accountId) {
      setError(t.txn.accountRequired);
      return;
    }
    if (type === "transfer" && (!toAccountId || toAccountId === accountId)) {
      setError(t.txn.sameAccountError);
      return;
    }

    startTransition(async () => {
      const result = await createTransaction({
        type,
        amount: minor,
        date,
        accountId,
        toAccountId: type === "transfer" ? toAccountId : null,
        areaId: type === "transfer" ? null : areaId,
        categoryId: type === "transfer" ? null : categoryId,
        payee: payee.trim() || null,
        note: note.trim() || null,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      router.refresh();
      if (addAnother) {
        // Keep the context (account, category, date) and clear only the amount —
        // entering a run of receipts is the case this optimises for.
        setRaw("");
        setPayee("");
        setNote("");
        amountRef.current?.focus();
      } else {
        onClose();
      }
    });
  };

  /**
   * On a desktop the numpad is a mouse target, but the keyboard is right there —
   * so digits, the decimal point, Backspace and Enter all work directly.
   * Keystrokes are ignored while a text field has focus, otherwise typing a note
   * would silently change the amount.
   *
   * `saveRef` keeps the handler pointing at the current save closure without
   * re-binding the listener (and losing a keystroke) on every render.
   */
  const pressKey = useAmountKeys(currency);
  const amountRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef(save);

  // Assigning a ref during render is a React violation — it makes the value
  // unstable under concurrent rendering. Doing it in an effect (no dependency
  // array, so after every commit) keeps the handler current and stays legal.
  useEffect(() => {
    saveRef.current = save;
  });

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      if (typing || event.metaKey || event.ctrlKey || event.altKey) return;

      if (/^[0-9]$/.test(event.key)) setRaw((value) => pressKey(value, event.key));
      else if (event.key === "." || event.key === ",") setRaw((value) => pressKey(value, "."));
      else if (event.key === "Backspace") setRaw((value) => pressKey(value, "back"));
      else return;

      event.preventDefault();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, pressKey]);

  const typeTabs: Array<{ id: TxType; label: string }> = [
    { id: "expense", label: t.txn.expense },
    { id: "income", label: t.txn.income },
    { id: "transfer", label: t.txn.transfer },
  ];

  return (
      <Sheet
        open={open}
        onClose={onClose}
        title={t.quickAdd.title}
        onConfirm={() => saveRef.current(false)}
        className="md:max-w-3xl lg:max-w-5xl"
      >
        <div className="flex flex-col gap-4 p-4 lg:gap-5 lg:p-6">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface2 p-1">
            {typeTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchType(tab.id)}
                className={cn(
                  "rounded-lg py-2 text-sm font-medium transition",
                  type === tab.id
                    ? tab.id === "income"
                      ? "bg-income text-white"
                      : tab.id === "transfer"
                        ? "bg-accent text-white"
                        : "bg-expense text-white"
                    : "text-muted",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="lg:hidden">
            <AmountDisplay raw={raw} currency={currency} type={type} />
          </div>

          {/* With a keyboard, the whole entry is one line: amount, date, who,
              what for. autoFocus does nothing on a phone, where it's hidden. */}
          <div className="hidden items-end gap-3 lg:grid lg:grid-cols-[1.1fr_1.25fr_1.1fr_1.2fr]">
            <div>
              <label className="label" htmlFor="qa-amount">
                {t.common.amount}
              </label>
              <div className="relative">
                <input
                  id="qa-amount"
                  ref={amountRef}
                  value={raw}
                  onChange={(event) => setRaw(event.target.value.replace(/[^\d.,\u0660-\u0669\u066B]/g, ""))}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  autoFocus
                  className={cn(
                    "field tnum py-1.5 pe-14 text-2xl font-semibold",
                    type === "income" ? "text-income" : type === "expense" ? "text-expense" : "text-accent",
                  )}
                />
                <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted">
                  {currency}
                </span>
              </div>
            </div>
            <div>
              <span className="label">{t.common.date}</span>
              <DateField value={date} onChange={setDate} variant="field" />
            </div>
            <TextInput label={t.common.payee} value={payee} onChange={setPayee} placeholder={t.quickAdd.payeeHint} />
            <TextInput label={t.common.note} value={note} onChange={setNote} placeholder={t.quickAdd.noteHint} />
          </div>

          {data.templates.some((template) => template.txType === type) && (
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
              {data.templates
                .filter((template) => template.txType === type)
                .map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    onClick={() => applyTemplate(template)}
                    className="chip shrink-0"
                  >
                    <IconBadge name={template.icon} color="#6c7fff" size="sm" className="-ms-2 size-6" />
                    <span className="max-w-[8rem] truncate">{displayTitle(template, locale)}</span>
                  </button>
                ))}
            </div>
          )}

          <div className="lg:hidden">
            <DateField value={date} onChange={setDate} />
          </div>

          <EntryPickers
            data={data}
            kind={type === "income" ? "income" : "expense"}
            category={type === "transfer" ? undefined : { value: categoryId, onChange: setCategoryId }}
            account={{ value: accountId, onChange: setAccountId }}
            toAccount={type === "transfer" ? { value: toAccountId, onChange: setToAccountId } : undefined}
            area={type === "transfer" ? undefined : { value: areaId, onChange: setAreaId }}
          />

          <div className="lg:hidden">
            <Numpad value={raw} onChange={setRaw} currency={currency} />
          </div>

          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            className="flex items-center justify-center gap-1 text-sm text-muted lg:hidden"
          >
            {showMore ? t.quickAdd.lessDetails : t.quickAdd.moreDetails}
            {showMore ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </button>

          {showMore && (
            <div className="flex flex-col gap-3 lg:hidden">
              <TextInput label={t.common.payee} value={payee} onChange={setPayee} placeholder={t.quickAdd.payeeHint} />
              <TextInput label={t.common.note} value={note} onChange={setNote} placeholder={t.quickAdd.noteHint} />
            </div>
          )}

          {(account?.type === "card" || data.accounts.find((a) => a.id === toAccountId)?.type === "card") && (
            <p className="rounded-xl bg-warn-soft px-3 py-2 text-xs text-warn">{t.accounts.looseHint}</p>
          )}

          {error && (
            <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>
          )}

          <div className="flex gap-2 lg:justify-end">
            <button
              type="button"
              onClick={() => save(true)}
              disabled={pending}
              className="btn-ghost flex-1 lg:flex-none lg:px-6"
            >
              {t.quickAdd.saveAndAddAnother}
            </button>
            <button
              type="button"
              onClick={() => save(false)}
              disabled={pending}
              className="btn-primary flex-1 lg:min-w-48 lg:flex-none"
            >
              {pending ? t.common.saving : t.common.save}
            </button>
          </div>
        </div>
      </Sheet>
  );
}

function TextInput({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
}) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="field"
      />
    </label>
  );
}

/**
 * Shows the digits exactly as typed — including a trailing decimal point —
 * with thousands separators added to the whole part. Formatting the parsed
 * number instead would fight the user mid-entry, snapping "12." back to "12".
 */
function AmountDisplay({ raw, currency, type }: { raw: string; currency: string; type: TxType }) {
  const decimals = decimalsFor(currency);
  const [whole = "", fraction] = raw.split(".");

  const grouped = whole === "" ? "0" : Number(whole).toLocaleString("en-US");
  const shown = raw.includes(".") ? `${grouped}.${fraction ?? ""}` : grouped;

  const tone =
    type === "income" ? "text-income" : type === "transfer" ? "text-accent" : "text-ink";

  return (
    <div className="flex flex-col items-center gap-1 py-2">
      <div className={cn("tnum text-5xl font-semibold tracking-tight", tone, raw === "" && "opacity-40")}>
        {type === "expense" && raw !== "" ? "−" : type === "income" && raw !== "" ? "+" : ""}
        {shown}
      </div>
      <div className="text-xs uppercase tracking-wide text-muted">
        {currency}
        {decimals === 3 && <span className="ms-1 opacity-60">(1 = 1000)</span>}
      </div>
    </div>
  );
}
