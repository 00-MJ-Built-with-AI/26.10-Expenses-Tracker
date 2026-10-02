"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { DateField } from "@/components/ui/date-field";
import { Numpad, useAmountKeys } from "@/components/ui/numpad";
import { OptionPicker, type Option } from "@/components/ui/option-picker";
import { IconBadge } from "@/components/ui/icon";
import { createTransaction } from "@/app/actions/transactions";
import { noteTemplateUsed } from "@/app/actions/templates";
import { useI18n } from "@/lib/i18n/provider";
import { displayName, displayTitle } from "@/lib/display";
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
}: {
  open: boolean;
  onClose: () => void;
  data: PickerData;
  initialType?: TxType;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const [type, setType] = useState<TxType>(initialType);
  const [raw, setRaw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [picker, setPicker] = useState<"account" | "toAccount" | "area" | "category" | null>(null);

  const defaults = type === "income" ? data.defaults.income : data.defaults.expense;
  const [accountId, setAccountId] = useState<string | null>(defaults.accountId);
  const [toAccountId, setToAccountId] = useState<string | null>(null);
  const [areaId, setAreaId] = useState<string | null>(defaults.areaId);
  const [categoryId, setCategoryId] = useState<string | null>(defaults.categoryId);
  const [date, setDate] = useState(today());
  const [payee, setPayee] = useState("");
  const [note, setNote] = useState("");

  const account = data.accounts.find((a) => a.id === accountId) ?? null;
  const currency = account?.currency ?? "JOD";
  const minor = parseAmount(raw, currency) ?? 0;

  const accountOptions: Option[] = data.accounts.map((a) => ({
    id: a.id,
    label: displayName(a, locale),
    icon: a.icon,
    color: a.color,
    hint: a.currency !== "JOD" ? a.currency : null,
  }));

  const areaOptions: Option[] = data.areas.map((a) => ({
    id: a.id,
    label: displayName(a, locale),
    icon: a.icon,
    color: a.color,
  }));

  // Categories are grouped under their parent, and filtered to the kind that
  // matches the transaction type so an income entry never offers "Fuel".
  const categoryOptions: Option[] = useMemo(() => {
    const wanted = type === "income" ? "income" : "expense";
    const parents = new Map(data.categories.filter((c) => !c.parentId).map((c) => [c.id, c]));

    return data.categories
      .filter((c) => c.kind === wanted || c.kind === "both")
      .filter((c) => {
        // Hide a parent that only exists to group children.
        const hasChildren = data.categories.some((child) => child.parentId === c.id);
        return !hasChildren;
      })
      .map((c) => ({
        id: c.id,
        label: displayName(c, locale),
        icon: c.icon,
        color: c.color,
        group: c.parentId ? displayName(parents.get(c.parentId), locale) : null,
      }));
  }, [data.categories, locale, type]);

  const selectedCategory = data.categories.find((c) => c.id === categoryId) ?? null;
  const selectedArea = data.areas.find((a) => a.id === areaId) ?? null;
  const toAccount = data.accounts.find((a) => a.id === toAccountId) ?? null;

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
      else if (event.key === "Enter") saveRef.current(false);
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
    <>
      <Sheet open={open} onClose={onClose} title={t.quickAdd.title}>
        <div className="flex flex-col gap-4 p-4">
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

          <AmountDisplay raw={raw} currency={currency} type={type} />

          {data.templates.length > 0 && (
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

          <div className="flex flex-wrap gap-2">
            {/* The date sits with the other choices rather than behind "more
                details": back-dating yesterday's receipt is routine, and making
                it a two-step action was the wrong default. */}
            <DateField value={date} onChange={setDate} />

            {type !== "transfer" && (
              <Chip
                onClick={() => setPicker("category")}
                icon={selectedCategory?.icon}
                color={selectedCategory?.color}
                label={
                  selectedCategory ? displayName(selectedCategory, locale) : t.quickAdd.pickCategory
                }
                placeholder={!selectedCategory}
              />
            )}

            <Chip
              onClick={() => setPicker("account")}
              icon={account?.icon}
              color={account?.color}
              label={account ? displayName(account, locale) : t.quickAdd.pickAccount}
              placeholder={!account}
            />

            {type === "transfer" && (
              <Chip
                onClick={() => setPicker("toAccount")}
                icon={toAccount?.icon}
                color={toAccount?.color}
                label={toAccount ? `→ ${displayName(toAccount, locale)}` : t.txn.toAccount}
                placeholder={!toAccount}
              />
            )}

            {type !== "transfer" && (
              <Chip
                onClick={() => setPicker("area")}
                icon={selectedArea?.icon}
                color={selectedArea?.color}
                label={selectedArea ? displayName(selectedArea, locale) : t.quickAdd.pickArea}
                placeholder={!selectedArea}
              />
            )}
          </div>

          <Numpad value={raw} onChange={setRaw} currency={currency} />

          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            className="flex items-center justify-center gap-1 text-sm text-muted"
          >
            {showMore ? t.quickAdd.lessDetails : t.quickAdd.moreDetails}
            {showMore ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </button>

          {showMore && (
            <div className="flex flex-col gap-3">
              <div>
                <label className="label" htmlFor="qa-payee">
                  {t.common.payee}
                </label>
                <input
                  id="qa-payee"
                  value={payee}
                  onChange={(event) => setPayee(event.target.value)}
                  placeholder={t.quickAdd.payeeHint}
                  className="field"
                />
              </div>
              <div>
                <label className="label" htmlFor="qa-note">
                  {t.common.note}
                </label>
                <input
                  id="qa-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder={t.quickAdd.noteHint}
                  className="field"
                />
              </div>
            </div>
          )}

          {error && (
            <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => save(true)}
              disabled={pending}
              className="btn-ghost flex-1"
            >
              {t.quickAdd.saveAndAddAnother}
            </button>
            <button
              type="button"
              onClick={() => save(false)}
              disabled={pending}
              className="btn-primary flex-1"
            >
              {pending ? t.common.saving : t.common.save}
            </button>
          </div>
        </div>
      </Sheet>

      <OptionPicker
        open={picker === "category"}
        onClose={() => setPicker(null)}
        title={t.common.category}
        options={categoryOptions}
        selectedId={categoryId}
        onSelect={setCategoryId}
        allowNone
        noneLabel={t.common.none}
      />
      <OptionPicker
        open={picker === "account"}
        onClose={() => setPicker(null)}
        title={t.common.account}
        options={accountOptions}
        selectedId={accountId}
        onSelect={setAccountId}
      />
      <OptionPicker
        open={picker === "toAccount"}
        onClose={() => setPicker(null)}
        title={t.txn.toAccount}
        options={accountOptions.filter((option) => option.id !== accountId)}
        selectedId={toAccountId}
        onSelect={setToAccountId}
      />
      <OptionPicker
        open={picker === "area"}
        onClose={() => setPicker(null)}
        title={t.common.area}
        options={areaOptions}
        selectedId={areaId}
        onSelect={setAreaId}
        allowNone
        noneLabel={t.common.none}
      />
    </>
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

function Chip({
  label,
  icon,
  color,
  onClick,
  placeholder,
}: {
  label: string;
  icon?: string | null;
  color?: string | null;
  onClick: () => void;
  placeholder?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("chip", placeholder ? "border-dashed text-muted" : "chip-active")}
    >
      {!placeholder && <IconBadge name={icon} color={color} size="sm" className="-ms-2 size-6" />}
      <span className="max-w-[10rem] truncate">{label}</span>
    </button>
  );
}
