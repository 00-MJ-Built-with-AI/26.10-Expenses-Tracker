import type { db } from "./db";

type Client = Pick<typeof db, "debtEntry">;

/**
 * Move a debt's repaid total by `delta`, keeping the paid-back date honest: it
 * exists exactly while nothing is owed.
 */
export async function adjustDebt(client: Client, debtId: string | null, delta: number, date: string) {
  if (!debtId || delta === 0) return;
  const debt = await client.debtEntry.findUnique({ where: { id: debtId } });
  if (!debt) return;

  const settledAmount = Math.min(debt.amount, Math.max(0, debt.settledAmount + delta));
  await client.debtEntry.update({
    where: { id: debtId },
    data: { settledAmount, settledDate: settledAmount >= debt.amount ? (debt.settledDate ?? date) : null },
  });
}
