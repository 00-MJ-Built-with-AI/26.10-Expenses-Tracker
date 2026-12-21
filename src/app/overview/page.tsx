import { JourneyView } from "@/components/overview/journey-view";
import { getJourney } from "@/lib/journey";
import { cardColumns } from "@/lib/layout-prefs";
import { ensureHorizon } from "@/lib/plans/service";
import { getWorkspace } from "@/lib/workspace";

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const [workspace, params] = await Promise.all([getWorkspace(), searchParams]);
  const range = [6, 12, 24].find((n) => String(n) === params.m) ?? 12;

  // Bills with no end only have rows so far ahead; make sure they reach.
  await ensureHorizon(workspace.id, Math.max(workspace.horizonMonths, range + 1));
  const [journey, cards] = await Promise.all([
    getJourney(workspace.id, workspace.monthStartDay, range),
    cardColumns("overview", 4),
  ]);

  return (
    <main className="pb-6">
      <JourneyView journey={journey} range={range} cards={cards} />
    </main>
  );
}
