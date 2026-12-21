"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Pencil, Plus, TriangleAlert } from "lucide-react";

import { IconBadge } from "@/components/ui/icon";
import { AccountEditor } from "@/components/settings/account-manager";
import { useQuickAdd } from "@/components/quick-add/quick-add-provider";
import { clearCardOpening } from "@/app/actions/taxonomy";
import { useI18n } from "@/lib/i18n/provider";
import { displayName, displayTitle, fullName } from "@/lib/display";
import { cardFigures, openingLooksWrong } from "@/lib/card";
import { cn } from "@/lib/cn";
import type { AccountOverview } from "@/lib/accounts";

/**
 * One account at a glance: what's in it (or owed on it), what's left of the
 * limit, and which plans are paid from it with how much of each remains.
 */
export function AccountPanel({ account, linked = true }: { account: AccountOverview; linked?: boolean }) {
  const { t, locale, money, date: formatDate } = useI18n();
  const quickAdd = useQuickAdd();
  const [editing, setEditing] = useState(false);

  const show = (minor: number) => money(minor, { currency: account.currency, showCurrency: false });
  const card = cardFigures(account);
  const typeName = t.accounts[account.type as "cash" | "bank" | "card" | "wallet"];
  const secondLine = account.shortName ? `${fullName(account, locale)} · ${typeName}` : typeName;

  return (
    <section className="card flex flex-col gap-3 p-4">
      <header className="flex items-center gap-3">
        <IconBadge name={account.icon} color={account.color} />
        <div className="min-w-0 flex-1">
          {linked ? (
            <Link href={`/accounts/${account.id}`} className="block truncate font-semibold hover:text-accent">
              {displayName(account, locale)}
            </Link>
          ) : (
            <div className="truncate font-semibold">{displayName(account, locale)}</div>
          )}
          <div className="truncate text-xs text-muted">{secondLine}</div>
        </div>
        <button
          type="button"
          onClick={() => quickAdd.open({ accountId: account.id })}
          title={t.accounts.addHere}
          aria-label={t.accounts.addHere}
          className="rounded-lg p-2 text-muted transition hover:bg-surface2 hover:text-accent"
        >
          <Plus className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setEditing(true)}
          title={t.accounts.editAccount}
          aria-label={t.accounts.editAccount}
          className="rounded-lg p-2 text-muted transition hover:bg-surface2 hover:text-accent"
        >
          <Pencil className="size-4" />
        </button>
        {linked && (
          <Link
            href={`/accounts/${account.id}`}
            aria-label={t.accounts.viewAccount}
            className="rounded-lg p-2 text-muted transition hover:bg-surface2 hover:text-accent"
          >
            <ChevronLeft className="size-4 rotate-180 flip-rtl" />
          </Link>
        )}
      </header>

      {openingLooksWrong(account) && <OpeningWarning account={account} />}

      <div className="grid grid-cols-2 gap-3">
        {card ? (
          <>
            <Figure label={t.accounts.owed} value={show(card.owed)} tone={card.owed > 0 ? "expense" : undefined} />
            {card.left !== null && (
              <Figure
                label={t.accounts.left}
                value={show(card.left)}
                note={t.accounts.ofLimit(show(account.creditLimit!))}
                tone={card.left < 0 ? "expense" : "income"}
              />
            )}
          </>
        ) : (
          <Figure
            label={t.home.balance}
            value={show(account.balance)}
            tone={account.balance < 0 ? "expense" : "income"}
          />
        )}
        {(!card || card.left === null) && (
          <Figure label={t.accounts.spentThisMonth} value={show(account.spentThisCycle)} />
        )}
      </div>

      {card && card.left !== null && (
        <div className="h-1.5 overflow-hidden rounded-full bg-surface2">
          <div
            className={cn("h-full rounded-full", card.used > 0.8 ? "bg-expense" : "bg-accent")}
            style={{ width: `${Math.round(card.used * 100)}%` }}
          />
        </div>
      )}

      <div>
        <h3 className="label mb-1">{t.accounts.paidFromHere}</h3>
        {account.plans.length === 0 ? (
          <p className="text-xs text-muted">{t.accounts.noPlans}</p>
        ) : (
          <div className="divide-y divide-line/60">
            {account.plans.map((plan) => (
              <Link
                key={plan.id}
                href={`/plans/${plan.id}`}
                className="flex items-center gap-2 py-1.5 text-sm transition hover:text-accent"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{displayTitle(plan, locale)}</span>
                  <span className="block truncate text-xs text-muted">
                    {[
                      plan.area && displayName(plan.area, locale),
                      plan.nextDueDate && formatDate(plan.nextDueDate, "short"),
                      // Only a plan that ends has an amount left; an open bill
                      // would just show two years of itself.
                      plan.kind === "installment" &&
                        `${t.plans.remaining(show(plan.remainingAmount))} (×${plan.remainingCount})`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className={cn("tnum shrink-0 font-medium", plan.txType === "income" ? "text-income" : "text-expense")}>
                  {show(plan.amount)}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>

      {editing && <AccountEditor account={account} onClose={() => setEditing(false)} />}
    </section>
  );
}

function Figure({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "income" | "expense";
}) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-muted">{label}</div>
      <div
        className={cn(
          "tnum truncate text-xl font-semibold",
          tone === "income" ? "text-income" : tone === "expense" ? "text-expense" : "text-ink",
        )}
      >
        {value}
      </div>
      {note && <div className="tnum truncate text-[11px] text-muted">{note}</div>}
    </div>
  );
}

function OpeningWarning({ account }: { account: AccountOverview }) {
  const { t, money } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex items-start gap-2 rounded-xl bg-warn-soft px-3 py-2 text-xs text-warn">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        {t.accounts.openingLooksWrong(money(account.openingBalance, { currency: account.currency }))}
      </span>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            await clearCardOpening(account.id);
            router.refresh();
          })
        }
        className="shrink-0 rounded-lg border border-warn/50 px-2.5 py-1 font-medium transition hover:bg-warn hover:text-bg disabled:opacity-50"
      >
        {t.accounts.openingFix}
      </button>
    </div>
  );
}
