"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Download, Loader2, Upload } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { backupFileName } from "@/lib/backup-name";
import { useI18n } from "@/lib/i18n/provider";

/**
 * Download / restore for the whole workspace.
 *
 * Restore is deliberately three steps — pick the file, confirm in a dialog that
 * spells out what will be destroyed, and then a safety copy of the current
 * contents is downloaded before anything is touched. A single button that wipes
 * everything is a data-loss incident waiting to happen, and the safety copy is
 * the difference between "the file was wrong" and "the file was wrong and the
 * data is gone". If that copy can't be saved, the restore doesn't run.
 */
export function BackupPanel({ isOwner, children }: { isOwner: boolean; children?: ReactNode }) {
  const { t } = useI18n();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [, startTransition] = useTransition();

  const [pending, setPending] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  /**
   * Pulls a fresh backup of what's in the workspace right now and saves it to
   * the user's downloads. Returns false if anything went wrong, which stops the
   * restore — an unsaved safety copy is the whole point of having one.
   */
  const saveSafetyCopy = async (): Promise<boolean> => {
    try {
      const response = await fetch("/api/backup", { cache: "no-store" });
      if (!response.ok) return false;

      const blob = await response.blob();
      if (blob.size === 0) return false;

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = backupFileName(new Date(), "Expenses Backup (before restore)");
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      return true;
    } catch {
      return false;
    }
  };

  const restore = async () => {
    if (!pending || busy) return;
    setBusy(true);
    setError(null);
    setWarning(null);

    try {
      setStage(t.backup.savingSafetyCopy);
      if (!(await saveSafetyCopy())) {
        setError(t.backup.safetyCopyFailed);
        return;
      }

      setStage(t.backup.restoring);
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
        t.backup.restoredDetail(
          [
            `${s.transactions} ${t.nav.transactions}`,
            `${s.plans} ${t.plans.title}`,
            `${s.accounts} ${t.home.accounts}`,
            `${s.categories} ${t.common.category}`,
            `${s.debts} ${t.debts.title}`,
            `${s.attachments} ${t.attachments.title}`,
          ].join(" · "),
        ),
      );
      if (s.attachmentsWithoutFiles > 0) {
        setWarning(t.backup.receiptsMissing(s.attachmentsWithoutFiles));
      }
      startTransition(() => router.refresh());
    } catch {
      setError("Restore failed.");
    } finally {
      setBusy(false);
      setStage(null);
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

        {children}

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
              {busy ? (stage ?? t.backup.restoring) : t.backup.restore}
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
        {warning && (
          <p className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{warning}</p>
        )}
        {error && (
          <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{error}</p>
        )}
      </div>

      <Sheet
        open={pending !== null}
        onClose={() => setPending(null)}
        title={t.backup.confirmTitle}
        onConfirm={restore}
      >
        <div className="flex flex-col gap-4 p-4">
          <p className="text-sm text-muted">{t.backup.confirmBody}</p>
          <p className="rounded-xl bg-accent-soft px-3 py-2 text-xs text-accent">
            {t.backup.safetyCopy}
          </p>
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
