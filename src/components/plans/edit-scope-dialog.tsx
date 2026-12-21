"use client";

import { CalendarRange, CircleDot, History, Layers } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { useI18n } from "@/lib/i18n/provider";
import type { EditScope } from "@/lib/enums";

/**
 * The question Google Calendar asks, applied to money.
 *
 * "All past" is the extra one calendars don't offer, and it matters here: rent
 * that was actually higher for the last six months is a correction to history,
 * not a change to what's coming.
 */
export function EditScopeDialog({
  open,
  onClose,
  onChoose,
  mode = "edit",
  /** Hidden when the occurrence is the first in its series — there is no past. */
  showPast = true,
}: {
  open: boolean;
  onClose: () => void;
  onChoose: (scope: EditScope) => void;
  mode?: "edit" | "delete";
  showPast?: boolean;
}) {
  const { t } = useI18n();

  const options: Array<{ scope: EditScope; label: string; hint: string; icon: typeof CircleDot }> = [
    { scope: "this", label: t.editScope.this, hint: t.editScope.thisHint, icon: CircleDot },
    {
      scope: "this_and_future",
      label: t.editScope.thisAndFuture,
      hint: t.editScope.thisAndFutureHint,
      icon: CalendarRange,
    },
    ...(showPast
      ? [{ scope: "all_past" as const, label: t.editScope.allPast, hint: t.editScope.allPastHint, icon: History }]
      : []),
    { scope: "all", label: t.editScope.all, hint: t.editScope.allHint, icon: Layers },
  ];

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={mode === "delete" ? t.editScope.deleteTitle : t.editScope.title}
      // Enter takes the first option — always "this one only", the narrowest
      // of them. A keystroke should never be what rewrites a whole series.
      onConfirm={
        options.length > 0
          ? () => {
              onChoose(options[0].scope);
              onClose();
            }
          : undefined
      }
    >
      <div className="flex flex-col gap-2 p-4">
        <p className="pb-1 text-sm text-muted">{t.editScope.body}</p>

        {options.map(({ scope, label, hint, icon: Icon }) => (
          <button
            key={scope}
            type="button"
            onClick={() => {
              onChoose(scope);
              onClose();
            }}
            className="flex items-start gap-3 rounded-xl border border-line bg-surface2 p-3 text-start
                       transition active:scale-[0.99] active:border-accent"
          >
            <Icon
              className={`mt-0.5 size-5 shrink-0 ${mode === "delete" ? "text-expense" : "text-accent"}`}
            />
            <span className="min-w-0">
              <span className="block font-medium">{label}</span>
              <span className="block text-xs text-muted">{hint}</span>
            </span>
          </button>
        ))}

        <button type="button" onClick={onClose} className="btn-ghost mt-2">
          {t.common.cancel}
        </button>
      </div>
    </Sheet>
  );
}
