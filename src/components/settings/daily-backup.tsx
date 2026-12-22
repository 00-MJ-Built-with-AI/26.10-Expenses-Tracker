"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CloudUpload, Loader2 } from "lucide-react";

import { setBackupFolder } from "@/app/actions/backup";
import { useI18n } from "@/lib/i18n/provider";

/** Where the daily copy goes, when it last went, and a way to do it now. */
export function DailyBackup({
  folder,
  suggestions,
  lastSaved,
  problem,
}: {
  folder: string | null;
  /** Synced folders found on this computer, offered while none is chosen. */
  suggestions: string[];
  /** Already written out, in the computer's own time. */
  lastSaved: string | null;
  problem: string | null;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [text, setText] = useState(folder ?? suggestions[0] ?? "");
  const [error, setError] = useState<string | null>(null);

  const choose = (next: string | null) =>
    startTransition(async () => {
      const result = await setBackupFolder(next);
      setError(result.ok ? null : result.error);
      router.refresh();
    });
  const shown = error ?? problem;

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-surface2 p-3">
      <div>
        <div className="flex items-center gap-2 text-sm font-medium">
          <CloudUpload className="size-4 text-accent" />
          {t.backup.daily}
        </div>
        <p className="text-xs text-muted">{t.backup.dailyHint}</p>
      </div>

      <label className="label mb-0" htmlFor="backup-folder">{t.backup.folder}</label>
      <input
        id="backup-folder"
        dir="ltr"
        value={text}
        placeholder="G:\My Drive\Masareef Backups"
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => event.key === "Enter" && !pending && text.trim() && choose(text)}
        className="field py-2 text-sm"
      />
      {suggestions.filter((item) => item !== text).map((item) => (
        <button key={item} type="button" dir="ltr" onClick={() => setText(item)} className="truncate text-start text-xs text-accent">
          {item}
        </button>
      ))}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending || !text.trim()}
          onClick={() => choose(text)}
          className="btn-primary flex-1 whitespace-nowrap px-3 py-2 text-sm"
        >
          {pending && <Loader2 className="size-4 animate-spin" />}
          {folder === null ? t.backup.turnOn : folder === text ? t.backup.saveNow : t.common.save}
        </button>
        {folder !== null && (
          <button type="button" disabled={pending} onClick={() => choose(null)} className="btn-ghost px-3 py-2 text-sm">
            {t.backup.turnOff}
          </button>
        )}
      </div>

      {shown ? (
        <p className="text-xs text-expense">{t.backup.problems[shown] ?? t.backup.problems.failed}</p>
      ) : (
        folder !== null && lastSaved && <p className="text-xs text-income">{t.backup.lastSaved(lastSaved)}</p>
      )}
    </div>
  );
}
