"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArchiveRestore, Plus, Trash2 } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { IconBadge } from "@/components/ui/icon";
import { Grip, lifted, useSortable } from "@/components/ui/sortable";
import { AppearancePicker, PALETTE } from "./appearance-picker";
import { removeAccount, restoreAccount, saveAccount } from "@/app/actions/taxonomy";
import { useI18n } from "@/lib/i18n/provider";
import { displayName } from "@/lib/display";
import { usePickerData } from "@/components/quick-add/quick-add-provider";
import { cardFigures, paysFrom } from "@/lib/card";
import { CURRENCIES, parseAmount, toMajor } from "@/lib/money";
import { cn } from "@/lib/cn";
import type { AccountType } from "@/lib/enums";

export type AccountRecord = {
  id: string;
  name: string;
  nameAr: string | null;
  shortName: string | null;
  type: string;
  currency: string;
  color: string;
  icon: string;
  openingBalance: number;
  creditLimit: number | null;
  statementDay: number | null;
  dueDay: number | null;
  payFromAccountId: string | null;
  includeInTotals: boolean;
  archived: boolean;
  balance: number;
};

export function AccountManager({ accounts }: { accounts: AccountRecord[] }) {
  const { t, locale, money } = useI18n();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [editing, setEditing] = useState<AccountRecord | "new" | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const active = accounts.filter((account) => !account.archived);
  const archived = accounts.filter((account) => account.archived);
  const sort = useSortable("Account", active.map((account) => account.id));

  return (
    <>
      <div className="flex flex-col gap-3">
        <button type="button" onClick={() => setEditing("new")} className="btn-primary md:self-start">
          <Plus className="size-4" />
          {t.accounts.newAccount}
        </button>

        {active.length === 0 && (
          <p className="rounded-2xl border border-dashed border-line px-4 py-10 text-center text-sm text-muted">
            {t.accounts.empty}
          </p>
        )}

        <div className="grid gap-2 md:grid-cols-2 2xl:grid-cols-3">
          {sort.order.map((id) => {
            const account = active.find((a) => a.id === id);
            if (!account) return null;
            const available = cardFigures(account)?.left ?? null;

            return (
              <div
                key={id}
                {...sort.item(id)}
                className={cn("card flex items-center gap-2 ps-3 transition hover:border-accent/40", lifted(sort, id))}
              >
              <Grip sort={sort} id={id} />
              <button
                type="button"
                onClick={() => setEditing(account)}
                className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pe-3 text-start"
              >
                <IconBadge name={account.icon} color={account.color} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{displayName(account, locale)}</span>
                  <span className="block text-xs text-muted">
                    {t.accounts[account.type as "cash" | "bank" | "card" | "wallet"]}
                    {available !== null && (
                      <>
                        {" · "}
                        {money(available, { currency: account.currency, showCurrency: false })}{" "}
                        {t.accounts.availableCredit}
                      </>
                    )}
                  </span>
                </span>
                <span
                  className={cn(
                    "tnum shrink-0 font-semibold",
                    account.balance < 0 ? "text-expense" : "text-ink",
                  )}
                >
                  {money(account.balance, { currency: account.currency, showCurrency: false })}
                </span>
              </button>
              </div>
            );
          })}
        </div>

        {archived.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => setShowArchived((value) => !value)}
              className="text-sm text-muted"
            >
              {showArchived ? t.common.hideArchived : `${t.common.showArchived} (${archived.length})`}
            </button>

            {showArchived && (
              <div className="card divide-y divide-line/60 p-1">
                {archived.map((account) => (
                  <div key={account.id} className="flex items-center gap-3 px-2 py-2.5">
                    <IconBadge name={account.icon} color={account.color} className="opacity-50" />
                    <span className="min-w-0 flex-1 truncate text-muted">
                      {displayName(account, locale)}
                    </span>
                    <button
                      type="button"
                      aria-label={t.common.restore}
                      onClick={() =>
                        startTransition(async () => {
                          await restoreAccount(account.id);
                          router.refresh();
                        })
                      }
                      className="rounded-lg p-2 text-muted transition active:bg-surface2"
                    >
                      <ArchiveRestore className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {editing && (
        <AccountEditor
          key={editing === "new" ? "new" : editing.id}
          account={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

/** "New account", on its own, for the Accounts screen. */
export function AddAccountButton() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn-primary px-3 py-2 text-sm">
        <Plus className="size-4" />
        {t.accounts.newAccount}
      </button>
      {open && <AccountEditor account={null} onClose={() => setOpen(false)} />}
    </>
  );
}

export function AccountEditor({
  account,
  onClose,
}: {
  account: AccountRecord | null;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const { accounts } = usePickerData();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [name, setName] = useState(account?.name ?? "");
  const [nameAr, setNameAr] = useState(account?.nameAr ?? "");
  const [shortName, setShortName] = useState(account?.shortName ?? "");
  const [color, setColor] = useState(account?.color ?? PALETTE[0]);
  const [icon, setIcon] = useState(account?.icon ?? "landmark");
  const [type, setType] = useState<AccountType>((account?.type as AccountType) ?? "bank");
  const [currency, setCurrency] = useState(account?.currency ?? "JOD");
  const [includeInTotals, setIncludeInTotals] = useState(account?.includeInTotals ?? true);

  // A card's starting point is asked as what was OWED, a positive number, and
  // stored as a negative balance. Asking for a card's "opening balance" invites
  // typing the limit, which counts the bank's money as yours.
  const startsAsCard = account?.type === "card";
  const [opening, setOpening] = useState(
    account ? String(toMajor(startsAsCard ? 0 - account.openingBalance : account.openingBalance, account.currency)) : "0",
  );
  const [creditLimit, setCreditLimit] = useState(
    account?.creditLimit != null ? String(toMajor(account.creditLimit, account.currency)) : "",
  );
  const [statementDay, setStatementDay] = useState(account?.statementDay ?? 25);
  const [dueDay, setDueDay] = useState(account?.dueDay ?? 10);
  const payers = accounts.filter((item) => item.type !== "card" && item.id !== account?.id);
  const [payFrom, setPayFrom] = useState<string | null>(
    // As a card would pay today, so what's shown is what happens.
    () => paysFrom("", [{ id: "", type: "card", payFromAccountId: account?.payFromAccountId }, ...payers]) || null,
  );

  const types: Array<[AccountType, string]> = [
    ["cash", t.accounts.cash],
    ["bank", t.accounts.bank],
    ["card", t.accounts.card],
    ["wallet", t.accounts.wallet],
  ];

  const save = () => {
    if (pending) return;
    setError(null);
    if (!name.trim()) {
      setError(t.validation.required);
      return;
    }

    startTransition(async () => {
      const result = await saveAccount(account?.id ?? null, {
        name: name.trim(),
        nameAr: nameAr.trim() || null,
        shortName: shortName.trim() || null,
        color,
        icon,
        type,
        currency,
        openingBalance: (parseAmount(opening, currency) ?? 0) * (type === "card" ? -1 : 1) || 0,
        creditLimit: type === "card" ? (parseAmount(creditLimit, currency) ?? null) : null,
        statementDay: type === "card" ? statementDay : null,
        dueDay: type === "card" ? dueDay : null,
        payFromAccountId: type === "card" ? payFrom : null,
        includeInTotals,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  };

  const remove = () => {
    startTransition(async () => {
      const result = await removeAccount(account!.id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      if (result.data.archived) {
        setNotice(t.common.archivedNote);
        return;
      }
      onClose();
    });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={account ? t.accounts.editAccount : t.accounts.newAccount}
      onConfirm={save}
      action={
        account ? (
          <button
            type="button"
            onClick={remove}
            aria-label={t.common.delete}
            className="rounded-lg p-2 text-expense transition active:bg-surface2"
          >
            <Trash2 className="size-5" />
          </button>
        ) : null
      }
    >
      <div className="flex flex-col gap-4 p-4">
        <div className="flex items-center gap-3">
          <IconBadge name={icon} color={color} size="lg" />
          <div className="flex-1">
            <label className="label" htmlFor="acc-name">
              {t.common.name}
            </label>
            <input
              id="acc-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="field"
              autoFocus
            />
          </div>
        </div>

        <div>
          <label className="label" htmlFor="acc-short">
            {t.accounts.shortName} <span className="normal-case">— {t.common.optional}</span>
          </label>
          <input
            id="acc-short"
            value={shortName}
            maxLength={14}
            onChange={(event) => setShortName(event.target.value)}
            className="field"
          />
          <p className="mt-1 text-xs text-muted">{t.accounts.shortNameHint}</p>
        </div>

        <div>
          <label className="label" htmlFor="acc-name-ar">
            {t.common.name} (العربية) <span className="normal-case">— {t.common.optional}</span>
          </label>
          <input
            id="acc-name-ar"
            value={nameAr}
            onChange={(event) => setNameAr(event.target.value)}
            dir="rtl"
            className="field"
          />
        </div>

        <div>
          <span className="label">{t.common.type}</span>
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-surface2 p-1">
            {types.map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  // The two kinds count in opposite directions, so a figure
                  // typed for one means something else for the other.
                  if ((value === "card") !== (type === "card")) {
                    setOpening("0");
                    // A card's debt is only taken off the total if asked for.
                    setIncludeInTotals(value !== "card");
                  }
                  setType(value);
                }}
                className={cn(
                  "rounded-lg py-1.5 text-xs font-medium transition",
                  type === value ? "bg-accent text-white" : "text-muted",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="acc-currency">
              {t.common.currency}
            </label>
            <select
              id="acc-currency"
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
              className="field"
            >
              {Object.keys(CURRENCIES).map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="acc-opening">
              {type === "card" ? t.accounts.owedNow : t.accounts.openingBalance}
            </label>
            <input
              id="acc-opening"
              inputMode="decimal"
              value={opening}
              onChange={(event) => setOpening(event.target.value)}
              className="field tnum"
            />
          </div>
        </div>
        <p className="-mt-2 text-xs text-muted">
          {type === "card" ? t.accounts.owedNowHint : t.accounts.openingBalanceHint}
        </p>

        {type === "card" && (
          <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
            <div>
              <label className="label" htmlFor="acc-limit">
                {t.accounts.creditLimit}
              </label>
              <input
                id="acc-limit"
                inputMode="decimal"
                value={creditLimit}
                onChange={(event) => setCreditLimit(event.target.value)}
                className="field tnum"
              />
            </div>
            <div>
              <label className="label" htmlFor="acc-payer">
                {t.accounts.payFrom}
              </label>
              <select
                id="acc-payer"
                value={payFrom ?? ""}
                onChange={(event) => setPayFrom(event.target.value || null)}
                className="field"
              >
                {payers.map((item) => (
                  <option key={item.id} value={item.id}>
                    {displayName(item, locale)}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted">{t.accounts.payFromHint}</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label" htmlFor="acc-statement">
                  {t.accounts.statementDay}
                </label>
                <input
                  id="acc-statement"
                  type="number"
                  min={1}
                  max={31}
                  value={statementDay}
                  onChange={(event) => setStatementDay(Number(event.target.value) || 1)}
                  className="field tnum"
                />
              </div>
              <div>
                <label className="label" htmlFor="acc-due">
                  {t.accounts.dueDay}
                </label>
                <input
                  id="acc-due"
                  type="number"
                  min={1}
                  max={31}
                  value={dueDay}
                  onChange={(event) => setDueDay(Number(event.target.value) || 1)}
                  className="field tnum"
                />
              </div>
            </div>
          </div>
        )}

        <label className="flex items-center gap-3 rounded-xl bg-surface2 px-3 py-2.5">
          <input
            type="checkbox"
            checked={includeInTotals}
            onChange={(event) => setIncludeInTotals(event.target.checked)}
            className="size-4 accent-[color:rgb(var(--accent))]"
          />
          <span className="text-sm">{type === "card" ? t.accounts.countOwed : t.accounts.includeInTotals}</span>
        </label>

        <AppearancePicker icon={icon} color={color} onIconChange={setIcon} onColorChange={setColor} />

        {notice && <p className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{notice}</p>}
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
