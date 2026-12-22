import Link from "next/link";
import { Tag } from "lucide-react";

/** "19 without a category" — shown only while there are any. */
export function CategoriseLink({ count, label }: { count: number; label: string }) {
  if (count === 0) return null;
  return (
    <Link
      href="/transactions/categorise"
      className="inline-flex items-center gap-2 rounded-xl bg-warn-soft px-3 py-2 text-sm font-medium text-warn transition hover:brightness-125"
    >
      <Tag className="size-4 shrink-0" />
      {label}
    </Link>
  );
}
