"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarClock, ChartPie, HandCoins, Home, ListOrdered, Plus, Settings,
} from "lucide-react";

import { cn } from "@/lib/cn";
import { useQuickAdd } from "@/components/quick-add/quick-add-provider";

export type SideNavLabels = {
  appName: string;
  home: string;
  transactions: string;
  plans: string;
  reports: string;
  debts: string;
  settings: string;
  add: string;
};

/**
 * Desktop navigation. A wide screen has room for every destination at once, so
 * the four-item compromise the phone makes isn't needed — Reports and Debts get
 * promoted out of Settings, where they only live because a bottom bar fits five
 * things at most.
 *
 * Positioned with logical properties (`start-0`, not `left-0`) so it moves to
 * the right-hand side in Arabic without a second stylesheet.
 */
export function SideNav({ labels, dueCount = 0 }: { labels: SideNavLabels; dueCount?: number }) {
  const pathname = usePathname();
  const quickAdd = useQuickAdd();

  const items = [
    { href: "/", label: labels.home, icon: Home },
    { href: "/transactions", label: labels.transactions, icon: ListOrdered },
    { href: "/plans", label: labels.plans, icon: CalendarClock, badge: dueCount },
    { href: "/reports", label: labels.reports, icon: ChartPie },
    { href: "/debts", label: labels.debts, icon: HandCoins },
    { href: "/settings", label: labels.settings, icon: Settings },
  ];

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <aside className="fixed inset-y-0 start-0 z-40 hidden w-60 flex-col gap-6 border-e border-line bg-surface px-4 py-6 lg:flex">
      <div className="px-2 text-lg font-semibold">{labels.appName}</div>

      <button type="button" onClick={() => quickAdd.open()} className="btn-primary w-full">
        <Plus className="size-5" strokeWidth={2.5} />
        {labels.add}
      </button>

      <nav className="flex flex-col gap-1">
        {items.map(({ href, label, icon: Icon, badge }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition",
                active ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-surface2 hover:text-ink",
              )}
            >
              <Icon className="size-5 shrink-0" strokeWidth={active ? 2.3 : 1.9} />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {!!badge && badge > 0 && (
                <span className="flex min-w-5 items-center justify-center rounded-full bg-expense px-1.5 text-[11px] font-medium text-white">
                  {badge > 9 ? "9+" : badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
