"use client";

import { useState, useTransition } from "react";
import Link from "next/link";

import { registerWithPassword, signInWithPassword } from "@/app/actions/auth";
import { useI18n } from "@/lib/i18n/provider";

type Mode = "signin" | "signup";

export function AuthForm({ mode, googleEnabled }: { mode: Mode; googleEnabled: boolean }) {
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setErrorKey(null);

    startTransition(async () => {
      const result =
        mode === "signup"
          ? await registerWithPassword({ name, email, password })
          : await signInWithPassword({ email, password });

      // On success the action redirects, so reaching here means it failed.
      if (!result.ok) setErrorKey(result.error);
    });
  };

  const message =
    errorKey && errorKey in t.auth
      ? (t.auth as unknown as Record<string, string>)[errorKey]
      : errorKey;

  return (
    <div className="flex min-h-[80vh] flex-col justify-center gap-6">
      <header className="text-center">
        <h1 className="text-2xl font-semibold">{t.app.name}</h1>
        <p className="mt-1 text-sm text-muted">
          {mode === "signup" ? t.auth.getStarted : t.auth.welcomeBack}
        </p>
      </header>

      {googleEnabled && (
        <>
          {/* A plain form post, so the OAuth redirect isn't blocked by fetch. */}
          <form action="/api/auth/signin/google" method="post">
            <button type="submit" className="btn-ghost w-full">
              {t.auth.continueWithGoogle}
            </button>
          </form>

          <div className="flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-line" />
            {t.auth.or}
            <span className="h-px flex-1 bg-line" />
          </div>
        </>
      )}

      <form onSubmit={submit} className="flex flex-col gap-3">
        {mode === "signup" && (
          <div>
            <label className="label" htmlFor="auth-name">
              {t.auth.yourName}
            </label>
            <input
              id="auth-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              className="field"
            />
          </div>
        )}

        <div>
          <label className="label" htmlFor="auth-email">
            {t.auth.email}
          </label>
          <input
            id="auth-email"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            dir="ltr"
            className="field"
          />
        </div>

        <div>
          <label className="label" htmlFor="auth-password">
            {t.auth.password}
          </label>
          <input
            id="auth-password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            dir="ltr"
            className="field"
          />
        </div>

        {message && (
          <p className="rounded-xl bg-expense-soft px-3 py-2 text-sm text-expense">{message}</p>
        )}

        <button type="submit" disabled={pending} className="btn-primary mt-1">
          {pending ? t.common.saving : mode === "signup" ? t.auth.signUp : t.auth.signIn}
        </button>
      </form>

      <p className="text-center text-sm text-muted">
        {mode === "signup" ? t.auth.haveAccount : t.auth.noAccount}{" "}
        <Link href={mode === "signup" ? "/login" : "/register"} className="text-accent">
          {mode === "signup" ? t.auth.signIn : t.auth.signUp}
        </Link>
      </p>
    </div>
  );
}
