"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { useI18n } from "@/lib/i18n/provider";
import { arrive, goBack, noteScroll, parentOf } from "@/lib/trail";

/** Escape goes back a screen, but only once no pop-up is left for it to close. */
export function BackKey() {
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams().toString();

  useEffect(() => {
    const y = arrive(query ? `${pathname}?${query}` : pathname);
    // The list has to be on the page before it can be scrolled to.
    const frame = y !== null ? requestAnimationFrame(() => window.scrollTo(0, y)) : 0;

    const onScroll = () => noteScroll(window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, [pathname, query]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.repeat) return;
      // This listener is older than any pop-up's, so it hears the key first. The
      // pop-up is still on the page at that point: leave this press to it.
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      // Same for a search box being typed in: the first press leaves the box.
      const field = event.target as HTMLElement | null;
      if (parentOf(pathname) === null && field?.matches?.("input, textarea, select")) {
        event.preventDefault();
        field.blur();
        return;
      }
      if (goBack((url) => router.push(url, { scroll: false }), pathname)) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pathname, router]);

  return null;
}

/** The arrow beside a title. Same journey as Escape. */
export function BackLink({ fallback }: { fallback: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();

  return (
    <Link
      href={fallback}
      title={t.settings.back}
      aria-label={t.common.back}
      onClick={(event) => {
        // A click meant for a new tab stays an ordinary link.
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        if (goBack((url) => router.push(url, { scroll: false }), pathname)) event.preventDefault();
      }}
      className="rounded-lg p-2 text-muted transition hover:bg-surface2"
    >
      <ChevronLeft className="size-5 flip-rtl" />
    </Link>
  );
}
