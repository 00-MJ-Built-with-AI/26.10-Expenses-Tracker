"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarClock, Home, ListOrdered, Plus, Settings } from "lucide-react";

import { cn } from "@/lib/cn";
import { useQuickAdd } from "@/components/quick-add/quick-add-provider";

type NavLabels = {
  home: string;
  transactions: string;
  add: string;
  plans: string;
  more: string;
};

const ITEMS = [
  { href: "/", labelKey: "home", icon: Home },
  { href: "/transactions", labelKey: "transactions", icon: ListOrdered },
  { href: "/plans", labelKey: "plans", icon: CalendarClock },
  { href: "/settings", labelKey: "more", icon: Settings },
] as const;

/**
 * Four destinations with the + sitting in the middle. The add button is the
 * whole point of the app, so it's the largest target on screen and reachable
 * by either thumb.
 */
export function BottomNav({ labels, dueCount = 0 }: { labels: NavLabels; dueCount?: number }) {
  const pathname = usePathname();
  const quickAdd = useQuickAdd();

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  const [left, right] = [ITEMS.slice(0, 2), ITEMS.slice(2)];

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur safe-bottom lg:hidden">
      <div className="mx-auto flex h-[72px] w-full max-w-lg items-center justify-around px-2">
        {left.map((item) => (
          <NavLink
            key={item.href}
            href={item.href}
            icon={item.icon}
            label={labels[item.labelKey]}
            active={isActive(item.href)}
            badge={item.href === "/plans" ? dueCount : 0}
          />
        ))}

        <button
          type="button"
          onClick={() => quickAdd.open()}
          aria-label={labels.add}
          className="-mt-8 flex size-16 items-center justify-center rounded-full bg-accent
                     text-white shadow-lg shadow-accent/30 transition active:scale-95"
        >
          <Plus className="size-8" strokeWidth={2.5} />
        </button>

        {right.map((item) => (
          <NavLink
            key={item.href}
            href={item.href}
            icon={item.icon}
            label={labels[item.labelKey]}
            active={isActive(item.href)}
            badge={item.href === "/plans" ? dueCount : 0}
          />
        ))}
      </div>
    </nav>
  );
}

function NavLink({
  href,
  icon: Icon,
  label,
  active,
  badge = 0,
}: {
  href: string;
  icon: typeof Home;
  label: string;
  active: boolean;
  badge?: number;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex w-16 flex-col items-center gap-1 py-2 text-[11px] transition",
        active ? "text-accent" : "text-muted",
      )}
    >
      <span className="relative">
        <Icon className="size-5" strokeWidth={active ? 2.4 : 1.9} />
        {badge > 0 && (
          <span
            className="absolute -end-2 -top-1.5 flex min-w-4 items-center justify-center rounded-full
                       bg-expense px-1 text-[10px] font-medium text-white"
          >
            {badge > 9 ? "9+" : badge}
          </span>
        )}
      </span>
      <span className="truncate">{label}</span>
    </Link>
  );
}
