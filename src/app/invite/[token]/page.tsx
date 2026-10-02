import { redirect } from "next/navigation";
import Link from "next/link";

import { acceptInvite } from "@/app/actions/auth";
import { getContextOrNull, getLocale } from "@/lib/workspace";
import { getDictionary } from "@/lib/i18n";

/**
 * Accepting happens on load rather than behind a button: the person already
 * chose to accept by opening the link they were sent.
 *
 * Signing in first is required, so an unauthenticated visitor is sent to the
 * login page and lands back here afterwards.
 */
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, locale, context] = await Promise.all([
    params,
    getLocale(),
    getContextOrNull(),
  ]);
  const t = getDictionary(locale);

  if (!context) {
    redirect(`/login?callbackUrl=${encodeURIComponent(`/invite/${token}`)}`);
  }

  const result = await acceptInvite(token);
  if (result.ok) redirect("/");

  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center gap-4 text-center">
      <p className="rounded-xl bg-expense-soft px-4 py-3 text-sm text-expense">{result.error}</p>
      <Link href="/" className="btn-ghost">
        {t.nav.home}
      </Link>
    </main>
  );
}
