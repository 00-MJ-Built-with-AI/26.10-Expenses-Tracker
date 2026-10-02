import Link from "next/link";
import { ChevronLeft } from "lucide-react";

export function SettingsHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header className="flex items-center gap-2">
      <Link href="/settings" className="rounded-lg p-2 text-muted transition active:bg-surface2">
        <ChevronLeft className="size-5 flip-rtl" />
      </Link>
      <div className="min-w-0">
        <h1 className="truncate text-lg font-semibold">{title}</h1>
        {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
      </div>
    </header>
  );
}
