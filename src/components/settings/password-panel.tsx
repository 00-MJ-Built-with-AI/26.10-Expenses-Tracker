"use client";

import { useState, useTransition } from "react";
import { KeyRound } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { changePassword } from "@/app/actions/auth";
import { useI18n } from "@/lib/i18n/provider";

export function PasswordPanel({ hasPassword }: { hasPassword: boolean }) {
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");

  const reset = () => {
    setCurrent("");
    setNext("");
    setConfirm("");
    setErrorKey(null);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setErrorKey(null);

    if (next !== confirm) {
      setErrorKey("passwordsDontMatch");
      return;
    }

    startTransition(async () => {
      const result = await changePassword({
        currentPassword: hasPassword ? current : undefined,
        newPassword: next,
      });

      if (!result.ok) {
        setErrorKey(result.error);
        return;
      }

      reset();
      setDone(true);
      setOpen(false);
    });
  };

  const message =
    errorKey && errorKey in t.auth
      ? (t.auth as unknown as Record<string, string>)[errorKey]
      : errorKey;

  return (
    <>
      <div className="card flex items-center gap-3 p-3">
        <KeyRound className="size-5 shrink-0 text-muted" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">
            {hasPassword ? t.auth.changePassword : t.auth.setPassword}
          </span>
          {done && <span className="block text-xs text-income">{t.auth.passwordChanged}</span>}
          {!done && !hasPassword && (
            <span className="block text-xs text-muted">{t.auth.setPasswordHint}</span>
          )}
        </span>
        <button
          type="button"
          onClick={() => {
            reset();
            setDone(false);
            setOpen(true);
          }}
          className="btn-ghost px-3 py-2 text-sm"
        >
          {t.common.edit}
        </button>
      </div>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={hasPassword ? t.auth.changePassword : t.auth.setPassword}
      >
        <form onSubmit={submit} className="flex flex-col gap-3 p-4">
          {hasPassword && (
            <div>
              <label className="label" htmlFor="pw-current">
                {t.auth.currentPassword}
              </label>
              <input
                id="pw-current"
                type="password"
                autoComplete="current-password"
                value={current}
                onChange={(event) => setCurrent(event.target.value)}
                dir="ltr"
                className="field"
                required
              />
            </div>
          )}

          <div>
            <label className="label" htmlFor="pw-new">
              {t.auth.newPassword}
            </label>
            <input
              id="pw-new"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={next}
              onChange={(event) => setNext(event.target.value)}
              dir="ltr"
              className="field"
              required
            />
          </div>

          <div>
            <label className="label" htmlFor="pw-confirm">
              {t.auth.confirmPassword}
            </label>
            <input
              id="pw-confirm"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              dir="ltr"
              className="field"
              required
            />
          </div>

          {message && (
            <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{message}</p>
          )}

          <div className="mt-1 flex gap-2">
            <button type="button" onClick={() => setOpen(false)} className="btn-ghost flex-1">
              {t.common.cancel}
            </button>
            <button type="submit" disabled={pending} className="btn-primary flex-1">
              {pending ? t.common.saving : t.common.save}
            </button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
