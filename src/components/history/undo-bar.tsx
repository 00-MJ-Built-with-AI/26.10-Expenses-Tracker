"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Undo2, X } from "lucide-react";

import { undoChange } from "@/app/actions/history";
import { useI18n } from "@/lib/i18n/provider";

type Latest = { id: string; verb: string; title: string };

/**
 * "Changed · Internet — Undo", for a few seconds after anything is saved.
 *
 * It needs no wiring in the forms: the layout re-renders after every write and
 * passes down the newest change, so a new id arriving IS the signal.
 */
export function UndoBar({ latest }: { latest: Latest | null }) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [seen, setSeen] = useState(latest?.id ?? null);
  const [shown, setShown] = useState<Latest | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (latest && latest.id !== seen) {
    setSeen(latest.id);
    setShown(latest);
    setError(null);
  }

  useEffect(() => {
    if (!shown) return;
    const id = window.setTimeout(() => setShown(null), 9000);
    return () => window.clearTimeout(id);
  }, [shown]);

  if (!shown) return null;

  const verb =
    shown.verb === "undo" ? t.history.undone : t.history[shown.verb as "create" | "update" | "delete" | "pay"];

  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-24 z-40 mx-auto flex w-fit max-w-[92vw] animate-pop-in items-center gap-3 rounded-2xl border border-line bg-surface2 py-2 pe-2 ps-4 text-sm shadow-2xl lg:bottom-6"
    >
      <span className="min-w-0 truncate">
        {error ?? (
          <>
            <span className="text-muted">{verb}</span>{" "}
            <span className="font-medium">{t.history.values[shown.title] ?? shown.title}</span>
          </>
        )}
      </span>
      {!error && (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await undoChange(shown.id);
              if (result.ok) router.refresh();
              else setError(result.error);
            })
          }
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 font-medium text-white disabled:opacity-50"
        >
          <Undo2 className="size-4" />
          {shown.verb === "undo" ? t.history.redo : t.history.undo}
        </button>
      )}
      <button
        type="button"
        aria-label={t.common.close}
        onClick={() => setShown(null)}
        className="rounded-lg p-1.5 text-muted transition hover:text-ink"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
