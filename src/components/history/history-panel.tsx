"use client";

import { useState, useTransition } from "react";
import { ChevronDown, History } from "lucide-react";

import { HistoryList } from "./history-list";
import { entryHistory } from "@/app/actions/history";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/cn";
import type { HistoryEntry } from "@/lib/history";

/** One entry's own history, loaded only when someone asks to see it. */
export function HistoryPanel({
  entity,
  rowId,
  onUndone,
}: {
  entity: string;
  rowId: string;
  onUndone?: () => void;
}) {
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);

  const load = () =>
    startTransition(async () => {
      setEntries(await entryHistory(entity, rowId));
    });

  return (
    <div className="rounded-xl border border-line">
      <button
        type="button"
        aria-expanded={entries !== null}
        onClick={() => (entries ? setEntries(null) : load())}
        className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm text-muted transition hover:text-ink"
      >
        <History className="size-4" />
        <span className="flex-1">{pending ? t.common.loading : t.history.title}</span>
        <ChevronDown className={cn("size-4 transition-transform", entries && "rotate-180")} />
      </button>

      {entries &&
        (entries.length > 0 ? (
          <HistoryList
            entries={entries}
            onUndone={() => {
              setEntries(null);
              onUndone?.();
            }}
            className="border-t border-line px-1"
          />
        ) : (
          <p className="border-t border-line px-3 py-3 text-xs text-muted">{t.history.emptyBody}</p>
        ))}
    </div>
  );
}
