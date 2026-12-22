/**
 * How credit cards count.
 *
 * A card is not a place money sits. What it owes is whatever is still to pay on
 * the installment plans inside it; paying one of those months takes money from
 * the account that pays the card's bill, and frees the same amount on the card.
 */

/** What a card owes and what's left on it. Its balance is minus what it owes. */
export function cardFigures(account: { type: string; creditLimit: number | null; balance: number }) {
  if (account.type !== "card") return null;
  return {
    owed: Math.max(0, -account.balance),
    left: account.creditLimit === null ? null : account.creditLimit + account.balance,
    used:
      account.creditLimit && account.creditLimit > 0
        ? Math.min(1, Math.max(0, -account.balance / account.creditLimit))
        : 0,
  };
}

/**
 * A card's balance: minus what's left on its plans, and minus anything already
 * owed when tracking began (stored as a negative opening balance).
 */
export function cardBalance(openingBalance: number, leftOnPlans: number) {
  const owed = leftOnPlans + Math.max(0, -openingBalance);
  return owed === 0 ? 0 : -owed;
}

type Payer = { id: string; type: string; payFromAccountId?: string | null; archived?: boolean };

/**
 * The account the money really leaves: the card's own choice, else the first
 * bank account, else anything that isn't a card. Not a card? Then itself.
 */
export function paysFrom(accountId: string, accounts: Payer[]): string {
  if (accounts.find((a) => a.id === accountId)?.type !== "card") return accountId;
  const chosen = accounts.find((a) => a.id === accountId)?.payFromAccountId;
  const usable = accounts.filter((a) => a.type !== "card" && !a.archived);
  return (usable.find((a) => a.id === chosen) ?? usable.find((a) => a.type === "bank") ?? usable[0])?.id ?? accountId;
}

/** Entries put on a card outside any plan. They count towards nothing. */
export const LOOSE_ON_CARD = { planId: null, account: { type: "card" } };
