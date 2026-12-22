import { cookies } from "next/headers";

import { JourneyView } from "@/components/overview/journey-view";
import { getEverydayAverage, getJourneyBase } from "@/lib/journey";
import { MAX_MONTHS } from "@/lib/journey-walk";
import { cardColumns } from "@/lib/layout-prefs";
import {
  CLOSED_COOKIE, parseClosed, parsePurchase, parseWhatIf, PURCHASE_COOKIE, RANGES, WHAT_IF_COOKIE,
} from "@/lib/overview-prefs";
import { ensureHorizon } from "@/lib/plans/service";
import { getWorkspace } from "@/lib/workspace";

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const [workspace, params, store] = await Promise.all([getWorkspace(), searchParams, cookies()]);
  await ensureHorizon(workspace.id, workspace.horizonMonths);

  // Always the whole four years: the screen decides how much to show, so
  // changing the range or trying out an income never waits for the server.
  const [base, average, cards] = await Promise.all([
    getJourneyBase(workspace.id, workspace.monthStartDay, MAX_MONTHS),
    getEverydayAverage(workspace.id, workspace.monthStartDay),
    cardColumns("overview", 4),
  ]);

  return (
    <main className="pb-6">
      <JourneyView
        base={base}
        initialRange={RANGES.find((n) => String(n) === params.m) ?? 12}
        initialClosed={parseClosed(store.get(CLOSED_COOKIE)?.value)}
        initialWhatIf={parseWhatIf(store.get(WHAT_IF_COOKIE)?.value)}
        initialPurchase={parsePurchase(store.get(PURCHASE_COOKIE)?.value)}
        average={average}
        cards={cards}
      />
    </main>
  );
}
