"use client";

import { Eye } from "lucide-react";

import { useActivityQuery } from "./filter-panel";
import { useI18n } from "@/lib/i18n/provider";

/** Says that paid entries are being left out, and brings them back. */
export function ShowPaidButton({ count }: { count: number }) {
  const { t } = useI18n();
  const { set, pending } = useActivityQuery();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => set({ paid: "1" })}
      className="inline-flex items-center gap-1.5 text-xs text-muted transition hover:text-accent"
    >
      <Eye className="size-3.5" />
      {t.txn.paidHidden(count)}
    </button>
  );
}
