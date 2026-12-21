/**
 * What a card owes and what's left on it.
 *
 * A card's balance is negative when money is owed. "Left" is the limit less
 * that — so a card with nothing on it has its whole limit left.
 */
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

/** The limit typed in as the opening balance — the bank's money counted as yours. */
export function openingLooksWrong(account: { type: string; creditLimit: number | null; openingBalance: number }) {
  return account.type === "card" && account.openingBalance > 0 && account.openingBalance === account.creditLimit;
}
