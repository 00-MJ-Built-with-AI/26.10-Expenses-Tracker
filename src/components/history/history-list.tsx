"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Pencil, Plus, Trash2, Undo2 } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { previewUndo, undoChange } from "@/app/actions/history";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/cn";
import type { FieldValue, HistoryEntry } from "@/lib/history";

const LOOK = {
  create: { icon: Plus, className: "bg-income-soft text-income" },
  update: { icon: Pencil, className: "bg-accent-soft text-accent" },
  delete: { icon: Trash2, className: "bg-expense-soft text-expense" },
  pay: { icon: Check, className: "bg-income-soft text-income" },
  undo: { icon: Undo2, className: "bg-warn-soft text-warn" },
} as const;

/** A list of changes, each of which can be gone back to. */
export function HistoryList({
  entries,
  onUndone,
  className,
}: {
  entries: HistoryEntry[];
  /** Called once an undo has gone through. */
  onUndone?: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState<{ id: string; stack: HistoryEntry[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const undo = (id: string) =>
    startTransition(async () => {
      const result = await undoChange(id);
      setConfirming(null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setError(null);
      router.refresh();
      onUndone?.();
    });

  // One change goes straight back. Several stacked on the same entry are
  // listed first, so nobody loses a later edit without seeing it named.
  const ask = (id: string) =>
    startTransition(async () => {
      const stack = await previewUndo(id);
      if (stack.length > 1) setConfirming({ id, stack });
      else undo(id);
    });

  return (
    <>
      {error && <p className="mb-2 rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>}

      <div className={cn("divide-y divide-line/60", className)}>
        {entries.map((entry) => (
          <div key={entry.id} className="flex items-start gap-3 px-2 py-2.5">
            <Summary entry={entry} />
            <button
              type="button"
              disabled={pending}
              onClick={() => ask(entry.id)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs text-muted transition hover:border-accent hover:text-accent disabled:opacity-50"
            >
              <Undo2 className="size-3.5" />
              {entry.verb === "undo" ? t.history.redo : t.history.undo}
            </button>
          </div>
        ))}
      </div>

      <Sheet
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title={t.history.confirmTitle}
        onConfirm={() => confirming && !pending && undo(confirming.id)}
      >
        {confirming && (
          <div className="flex flex-col gap-4 p-4">
            <p className="text-sm text-muted">{t.history.alsoUndoes(confirming.stack.length)}</p>
            <div className="max-h-[45vh] divide-y divide-line/60 overflow-y-auto rounded-xl bg-surface2/50">
              {confirming.stack.map((entry) => (
                <div key={entry.id} className="flex items-start gap-3 px-3 py-2">
                  <Summary entry={entry} />
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirming(null)} className="btn-ghost flex-1">
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => undo(confirming.id)}
                className="btn-primary flex-1"
              >
                {t.history.goBack}
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}

function Summary({ entry }: { entry: HistoryEntry }) {
  const { t, locale } = useI18n();
  const look = LOOK[entry.verb as keyof typeof LOOK] ?? LOOK.update;
  const verb =
    entry.verb === "undo" ? t.history.undone : t.history[entry.verb as "create" | "update" | "delete" | "pay"];

  const when = new Intl.DateTimeFormat(locale === "ar" ? "ar-JO-u-nu-latn" : "en-US", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(entry.at));

  return (
    <>
      <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full", look.className)}>
        <look.icon className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="text-muted">{verb}</span>
          <span className="min-w-0 truncate font-medium">
            {t.history.values[entry.title] ?? entry.title}
          </span>
          {/* The server's clock and the browser's can sit in different zones. */}
          <span className="text-xs text-muted" suppressHydrationWarning>
            {when}
            {entry.who ? ` · ${entry.who}` : ""}
          </span>
        </div>

        <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
          {entry.fields.map(({ field, before, after }) => (
            <span key={field} className="inline-flex items-center gap-1">
              <span className="text-muted">{t.history.fields[field] ?? field}</span>
              {before && (
                <span className={cn(after ? "text-muted line-through" : "text-ink")}>
                  <Value value={before} />
                </span>
              )}
              {before && after && <ArrowRight className="size-3 text-muted flip-rtl" />}
              {after && <Value value={after} />}
              {before && !after && entry.verb !== "delete" && (
                <>
                  <ArrowRight className="size-3 text-muted flip-rtl" />
                  <span className="text-muted">{t.history.nothing}</span>
                </>
              )}
            </span>
          ))}
          {entry.others > 0 && <span className="text-muted">{t.history.more(entry.others)}</span>}
        </div>
      </div>
    </>
  );
}

function Value({ value }: { value: NonNullable<FieldValue> }) {
  const { t, money, date } = useI18n();
  if (value.kind === "money") {
    return <span className="tnum">{money(value.value, { currency: value.currency ?? undefined, showCurrency: false })}</span>;
  }
  if (value.kind === "date") return <>{date(value.value, "medium")}</>;
  return <>{t.history.values[value.value] ?? value.value}</>;
}
