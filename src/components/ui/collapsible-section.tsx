"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * A section you can fold away — for things worth keeping but not worth looking
 * at every day: finished plans, settled debts.
 *
 * It opens by default. Hiding history behind a closed drawer is how finished
 * items became invisible in the first place; the point is that they are there,
 * just out of the way of what still needs doing.
 */
export function CollapsibleSection({
  title,
  meta,
  defaultOpen = true,
  children,
}: {
  title: string;
  /** Small figure beside the title — a count, a total. */
  meta?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="mb-2 flex w-full items-center gap-2 rounded-lg px-1 py-1 text-start transition hover:bg-surface2/60"
      >
        <ChevronDown
          className={cn("size-4 shrink-0 text-muted transition-transform", !open && "-rotate-90 flip-rtl")}
        />
        <h2 className="min-w-0 truncate font-semibold">{title}</h2>
        {meta && <span className="tnum shrink-0 text-xs font-normal text-muted">{meta}</span>}
      </button>

      {open && children}
    </section>
  );
}
