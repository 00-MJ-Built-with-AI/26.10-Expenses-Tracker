"use client";

import Link from "next/link";
import { IconBadge } from "@/components/ui/icon";
import { useI18n } from "@/lib/i18n/provider";
import { displayName } from "@/lib/display";
import { cardFigures } from "@/lib/card";
import { cn } from "@/lib/cn";

type AccountWithBalance = {
  id: string;
  name: string;
  nameAr: string | null;
  shortName: string | null;
  type: string;
  currency: string;
  icon: string;
  color: string;
  balance: number;
  creditLimit: number | null;
  includeInTotals: boolean;
};

/**
 * Horizontally scrolling account cards. A credit card shows what's left of its
 * limit rather than a balance, because "how much can I still spend" is the
 * question people actually have about a card.
 */
export function AccountStrip({
  accounts,
  title,
  totalLabel,
}: {
  accounts: AccountWithBalance[];
  title: string;
  totalLabel: string;
}) {
  const { t, locale, money } = useI18n();

  // Only same-currency accounts can be summed without a rate; mixed-currency
  // totals belong on the reports screen where a conversion can be explained.
  const total = accounts
    .filter((account) => account.includeInTotals)
    .reduce((sum, account) => sum + account.balance, 0);

  if (accounts.length === 0) return null;

  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between px-1">
        <h2 className="font-semibold">{title}</h2>
        <span className="text-xs text-muted">
          {totalLabel}: <span className="tnum text-ink">{money(total)}</span>
        </span>
      </div>

      {/* Scrolls sideways on a phone where space is scarce; becomes a plain grid
          once there's room, since horizontal scrolling with a mouse is awkward. */}
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0 lg:grid-cols-2">
        {accounts.map((account) => {
          const card = cardFigures(account);
          const available = card?.left ?? null;

          return (
            <Link
              key={account.id}
              href={`/accounts/${account.id}`}
              className="card flex w-40 shrink-0 flex-col gap-1.5 p-3 transition active:scale-[0.98] hover:border-accent/40 md:w-auto"
            >
              <div className="flex items-center gap-2">
                <IconBadge name={account.icon} color={account.color} size="sm" />
                <span className="truncate text-sm">{displayName(account, locale)}</span>
              </div>

              <div
                className={cn(
                  "tnum font-semibold",
                  account.balance < 0 ? "text-expense" : "text-ink",
                )}
              >
                {money(card ? card.owed : account.balance, { currency: account.currency, showCurrency: false })}
                <span className="ms-1 text-xs font-normal text-muted">{card ? t.accounts.owed : account.currency}</span>
              </div>

              {available !== null && (
                <div className="text-[11px] text-muted">
                  <span className="tnum">
                    {money(available, { currency: account.currency, showCurrency: false })}
                  </span>{" "}
                  {t.accounts.left}
                </div>
              )}
              {!account.includeInTotals && <div className="text-[11px] text-muted">{t.accounts.notCounted}</div>}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
