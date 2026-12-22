"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarClock, ChartPie, CreditCard, Download, HandCoins, History, Home, ListOrdered, Plus, Route, Settings,
  Undo2,
} from "lucide-react";

import { undoChange } from "@/app/actions/history";
import { cn } from "@/lib/cn";
import { useQuickAdd } from "@/components/quick-add/quick-add-provider";
import {
  clampNavWidth, NAV_DEFAULT, NAV_ICONS_BELOW, NAV_ORDER_COOKIE, NAV_WIDTH_COOKIE, type NavId,
} from "@/lib/nav";

export type SideNavLabels = Record<NavId, string> & {
  appName: string;
  add: string;
  resize: string;
  saveBackup: string;
  undoLast: string;
  reorder: string;
};

const ITEMS: Record<NavId, { href: string; icon: typeof Home }> = {
  home: { href: "/", icon: Home },
  overview: { href: "/overview", icon: Route },
  transactions: { href: "/transactions", icon: ListOrdered },
  plans: { href: "/plans", icon: CalendarClock },
  debts: { href: "/debts", icon: HandCoins },
  accounts: { href: "/accounts", icon: CreditCard },
  reports: { href: "/reports", icon: ChartPie },
  history: { href: "/history", icon: History },
  settings: { href: "/settings", icon: Settings },
};

const remember = (name: string, value: string | number) => {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
};

/**
 * Desktop navigation: drag its edge to resize, drag an item to move it. Both
 * also work from the keyboard — arrow keys on the edge, Alt+arrows on an item.
 *
 * The width lives in a CSS variable on <html> so the page content, rendered on
 * the server, can follow it. Positioned with logical properties so it moves to
 * the right-hand side in Arabic without a second stylesheet.
 */
export function SideNav({
  labels,
  dueCount = 0,
  debtCount = 0,
  lastChangeId,
  initialOrder,
  initialWidth,
  backupNote,
}: {
  labels: SideNavLabels;
  dueCount?: number;
  debtCount?: number;
  /** What "undo last change" would undo, if anything. */
  lastChangeId: string | null;
  initialOrder: NavId[];
  initialWidth: number;
  /** When the daily backup last ran, or that it failed. Null when it's off. */
  backupNote: { text: string; bad: boolean } | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const quickAdd = useQuickAdd();
  const [undoing, startUndo] = useTransition();

  const [order, setOrder] = useState(initialOrder);
  const [width, setWidth] = useState(initialWidth);
  const [dragging, setDragging] = useState<NavId | null>(null);
  const resizing = useRef(false);

  const iconsOnly = width < NAV_ICONS_BELOW;

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  const resize = (next: number, save: boolean) => {
    const clamped = clampNavWidth(next);
    setWidth(clamped);
    document.documentElement.style.setProperty("--nav-w", `${clamped}px`);
    if (save) remember(NAV_WIDTH_COOKIE, clamped);
  };

  const fromPointer = (clientX: number) =>
    document.documentElement.dir === "rtl" ? window.innerWidth - clientX : clientX;

  const move = (id: NavId, to: number) => {
    const next = order.filter((item) => item !== id);
    next.splice(Math.max(0, Math.min(next.length, to)), 0, id);
    setOrder(next);
    remember(NAV_ORDER_COOKIE, next.join("."));
  };

  return (
    <aside
      className={cn(
        "fixed inset-y-0 start-0 z-40 hidden w-[var(--nav-w)] flex-col gap-5 border-e border-line bg-surface py-5 lg:flex",
        iconsOnly ? "px-2.5" : "px-3",
      )}
    >
      {!iconsOnly && <div className="truncate px-2 text-lg font-semibold">{labels.appName}</div>}

      <button
        type="button"
        onClick={() => quickAdd.open()}
        title={labels.add}
        aria-label={labels.add}
        className={cn("btn-primary w-full", iconsOnly && "px-0")}
      >
        <Plus className="size-5 shrink-0" strokeWidth={2.5} />
        {!iconsOnly && <span className="truncate">{labels.add}</span>}
      </button>

      <nav className="flex min-h-0 flex-col gap-1 overflow-y-auto">
        {order.map((id, index) => {
          const { href, icon: Icon } = ITEMS[id];
          const active = isActive(href);
          const badge = id === "plans" ? dueCount : id === "debts" ? debtCount : 0;
          return (
            <Link
              key={id}
              href={href}
              title={iconsOnly ? labels[id] : labels.reorder}
              aria-label={labels[id]}
              draggable
              onDragStart={(event) => {
                setDragging(id);
                event.dataTransfer.effectAllowed = "move";
              }}
              // Reordering as you pass over, so the result is visible before
              // letting go rather than guessed at.
              onDragOver={(event) => {
                if (!dragging) return;
                event.preventDefault();
                if (dragging !== id) move(dragging, index);
              }}
              onDrop={(event) => event.preventDefault()}
              onDragEnd={() => setDragging(null)}
              onKeyDown={(event) => {
                if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
                event.preventDefault();
                move(id, index + (event.key === "ArrowUp" ? -1 : 1));
              }}
              className={cn(
                "relative flex items-center gap-3 rounded-xl py-2.5 text-sm transition",
                iconsOnly ? "justify-center px-0" : "px-3",
                active ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-surface2 hover:text-ink",
                dragging === id && "opacity-40",
              )}
            >
              <Icon className="size-5 shrink-0" strokeWidth={active ? 2.3 : 1.9} />
              {!iconsOnly && <span className="min-w-0 flex-1 truncate">{labels[id]}</span>}
              {badge > 0 && (
                <span
                  className={cn(
                    "flex min-w-5 items-center justify-center rounded-full bg-expense px-1.5 text-[11px] font-medium text-white",
                    iconsOnly && "absolute end-0.5 top-0.5 min-w-4 px-1 text-[10px]",
                  )}
                >
                  {badge > 9 ? "9+" : badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* The two things worth reaching from anywhere. */}
      <div className="mt-auto flex flex-col gap-1 border-t border-line pt-3">
        <Shortcut href="/api/backup" icon={<Download className="size-5 shrink-0" />} label={labels.saveBackup} iconsOnly={iconsOnly} note={backupNote} />
        <Shortcut
          icon={<Undo2 className="size-5 shrink-0" />}
          label={labels.undoLast}
          iconsOnly={iconsOnly}
          disabled={!lastChangeId || undoing}
          onClick={() =>
            lastChangeId &&
            startUndo(async () => {
              await undoChange(lastChangeId);
              router.refresh();
            })
          }
        />
      </div>

      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={labels.resize}
        aria-valuenow={width}
        title={labels.resize}
        tabIndex={0}
        onPointerDown={(event) => {
          resizing.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          event.preventDefault();
        }}
        onPointerMove={(event) => {
          if (resizing.current) resize(fromPointer(event.clientX), false);
        }}
        onPointerUp={(event) => {
          if (!resizing.current) return;
          resizing.current = false;
          resize(fromPointer(event.clientX), true);
        }}
        onDoubleClick={() => resize(NAV_DEFAULT, true)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const outward = (event.key === "ArrowRight") !== (document.documentElement.dir === "rtl");
          resize(width + (outward ? 16 : -16), true);
        }}
        className="absolute inset-y-0 -end-1 w-2 cursor-col-resize touch-none transition hover:bg-accent/40 focus-visible:bg-accent/60 focus-visible:outline-none active:bg-accent/60"
      />
    </aside>
  );
}

function Shortcut({
  icon,
  label,
  iconsOnly,
  href,
  onClick,
  disabled,
  note,
}: {
  icon: ReactNode;
  label: string;
  iconsOnly: boolean;
  /** A download, when there's nothing to run. */
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  /** A second, smaller line. */
  note?: { text: string; bad: boolean } | null;
}) {
  const className = cn(
    "relative flex w-full items-center gap-3 rounded-xl py-2 text-sm text-muted transition hover:bg-surface2 hover:text-ink disabled:opacity-40",
    iconsOnly ? "justify-center px-0" : "px-3",
  );
  const body = (
    <>
      {icon}
      {!iconsOnly && (
        <span className="min-w-0 text-start">
          <span className="block truncate">{label}</span>
          {note && <span className={cn("block truncate text-[11px]", note.bad ? "text-expense" : "text-muted")}>{note.text}</span>}
        </span>
      )}
      {iconsOnly && note?.bad && <span className="absolute end-1 top-1 size-2 rounded-full bg-expense" />}
    </>
  );
  return href ? (
    <a href={href} download title={note ? `${label} · ${note.text}` : label} aria-label={label} className={className}>
      {body}
    </a>
  ) : (
    <button type="button" onClick={onClick} disabled={disabled} title={label} aria-label={label} className={className}>
      {body}
    </button>
  );
}
