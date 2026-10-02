"use client";

import { useTransition } from "react";
import { LogOut } from "lucide-react";

import { signOutAction } from "@/app/actions/auth";
import { useI18n } from "@/lib/i18n/provider";

export function SignOutButton({ email }: { email: string }) {
  const { t } = useI18n();
  const [pending, startTransition] = useTransition();

  return (
    <div className="card flex items-center gap-3 p-3">
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-muted">{t.auth.signedInAs}</span>
        <span className="block truncate text-sm">{email}</span>
      </span>
      <button
        type="button"
        disabled={pending}
        onClick={() => startTransition(() => signOutAction())}
        className="btn-ghost px-3 py-2 text-sm"
      >
        <LogOut className="size-4 flip-rtl" />
        {t.auth.signOut}
      </button>
    </div>
  );
}
