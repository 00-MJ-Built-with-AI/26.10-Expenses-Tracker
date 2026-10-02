"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Loader2, Upload } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { useI18n } from "@/lib/i18n/provider";

/**
 * Download / restore for the whole workspace.
 *
 * Restore is deliberately two steps — pick the file, then confirm in a dialog
 * that spells out what will be destroyed. A single button that wipes everything
 * is a data-loss incident waiting to happen.
 */
export function BackupPanel({ isOwner }: { isOwner: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [, startTransition] = useTransition();

  const [pending, setPending] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const restore = async () => {
    if (!pending) return;
    setBusy(true);
    setError(null);

    try {
      const body = new FormData();
      body.set("file", pending);
      const response = await fetch("/api/backup", { method: "POST", body });
      const payload = await response.json();

      if (!response.ok) {
        setError(payload.error ?? "Restore failed.");
        return;
      }

      const s = payload.summary;
      setDone(
        `${t.backup.restored}: ${s.transactions} · ${s.accounts} · ${s.categories} · ${s.plans}`,
      );
      startTransition(() => router.refresh());
    } catch {
      setError("Restore failed.");
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  return (
    <>
      <div className="card flex flex-col gap-3 p-3">
        <div>
          <div className="font-medium">{t.backup.title}</div>
          <p className="text-xs text-muted">{t.backup.subtitle}</p>
        </div>

        <a href="/api/backup" download className="btn-ghost justify-start text-sm">
          <Download className="size-4" />
          {t.backup.download}
        </a>
        <p className="-mt-1 text-xs text-muted">{t.backup.downloadHint}</p>

        {isOwner ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="btn-ghost justify-start text-sm"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
              {busy ? t.backup.restoring : t.backup.restore}
            </button>
            <p className="-mt-1 text-xs text-muted">{t.backup.restoreHint}</p>

            <input
              ref={inputRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) {
                  setDone(null);
                  setError(null);
                  setPending(file);
                }
                event.target.value = "";
              }}
            />
          </>
        ) : (
          <p className="text-xs text-muted">{t.backup.ownerOnly}</p>
        )}

        {done && (
          <p className="rounded-xl bg-income-soft px-3 py-2 text-sm text-income">{done}</p>
        )}
        {error && (
          <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>
        )}
      </div>

      <Sheet
        open={pending !== null}
        onClose={() => setPending(null)}
        title={t.backup.confirmTitle}
      >
        <div className="flex flex-col gap-4 p-4">
          <p className="text-sm text-muted">{t.backup.confirmBody}</p>
          <p className="text-xs text-muted">{t.backup.peopleKept}</p>
          <p className="truncate rounded-xl bg-surface2 px-3 py-2 text-xs" dir="ltr">
            {pending?.name}
          </p>

          <div className="flex gap-2">
            <button type="button" onClick={() => setPending(null)} className="btn-ghost flex-1">
              {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={restore}
              className="btn flex-1 bg-expense text-white"
            >
              {busy ? t.backup.restoring : t.backup.confirmAction}
            </button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
