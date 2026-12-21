"use client";

import { useState } from "react";

import { DueList } from "@/components/due/due-list";
import { useI18n } from "@/lib/i18n/provider";
import type { DebtRecord, DueOccurrence } from "@/lib/queries";

/**
 * What's still to be paid, soonest first, a screenful at a time. A phone gets
 * a shorter first helping, since there it sits above the recorded entries.
 */
export function UpcomingList({
  occurrences,
  debts = [],
  initial = 20,
}: {
  occurrences: DueOccurrence[];
  debts?: DebtRecord[];
  initial?: number;
}) {
  const { t } = useI18n();
  const [all, setAll] = useState(false);

  return (
    <div className="flex flex-col gap-2">
      <DueList debts={debts} occurrences={all ? occurrences : occurrences.slice(0, initial)} phoneLimit={all ? undefined : 5} />
      {!all && occurrences.length > 5 && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className={`text-sm text-muted transition hover:text-accent ${occurrences.length > initial ? "" : "lg:hidden"}`}
        >
          {t.txn.showAll(occurrences.length)}
        </button>
      )}
    </div>
  );
}
