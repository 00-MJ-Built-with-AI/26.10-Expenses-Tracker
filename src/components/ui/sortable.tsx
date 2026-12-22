"use client";

import { startTransition, useId, useOptimistic, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { GripVertical } from "lucide-react";

import { reorder } from "@/app/actions/order";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/cn";

const place = (ids: string[], id: string, to: number) => {
  const next = ids.filter((other) => other !== id);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, id);
  return next;
};

/** Within this many pixels of the top or bottom, dragging scrolls the page. */
const EDGE = 70;

/**
 * Put a list in your own order by dragging. Things move as you pass over them,
 * so the result is visible before letting go. Works by mouse, by finger, and
 * with the arrow keys on a focused handle.
 *
 * Spread `item(id)` on each row or card and put a <Grip> inside it.
 */
export function useSortable(entity: Parameters<typeof reorder>[0], ids: string[]) {
  const group = useId();
  const [saved, setSaved] = useOptimistic(ids);
  const [draft, setDraft] = useState<string[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const order = draft ?? saved;

  const save = (next: string[], moved: string) => {
    setDraft(null);
    if (next.join() === saved.join()) return;
    startTransition(async () => {
      setSaved(next);
      await reorder(entity, next, moved);
    });
  };

  const start = (id: string, event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    let next = order;
    // What the pointer was last over. Cards differ in height, so after a swap
    // it can still be on the same one; acting again would swap them back.
    let over: string | null = id;
    let point = { x: event.clientX, y: event.clientY };
    setDragging(id);

    const look = () => {
      const target =
        document
          .elementFromPoint(point.x, point.y)
          ?.closest<HTMLElement>(`[data-sort-group="${group}"]`)?.dataset.sortId ?? null;
      if (target === over) return;
      over = target;
      if (!target || target === id) return;
      next = place(next, id, next.indexOf(target));
      setDraft(next);
    };
    const move = (e: PointerEvent) => {
      point = { x: e.clientX, y: e.clientY };
      look();
    };
    const scroll = window.setInterval(() => {
      const by = point.y < EDGE ? -14 : point.y > window.innerHeight - EDGE ? 14 : 0;
      if (!by) return;
      window.scrollBy(0, by);
      look();
    }, 16);

    const finish = (keep: boolean) => {
      window.clearInterval(scroll);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      setDragging(null);
      if (keep) save(next, id);
      else setDraft(null);
    };
    const drop = () => finish(true);
    const cancel = () => finish(false);
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Escape drops the drag, and nothing else on the page.
      e.stopImmediatePropagation();
      cancel();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  };

  const step = (id: string, event: KeyboardEvent<HTMLElement>) => {
    const forward = document.documentElement.dir === "rtl" ? "ArrowLeft" : "ArrowRight";
    const by =
      event.key === "ArrowDown" || event.key === forward ? 1
      : event.key === "ArrowUp" || event.key === "ArrowLeft" || event.key === "ArrowRight" ? -1
      : 0;
    if (!by) return;
    event.preventDefault();
    save(place(order, id, order.indexOf(id) + by), id);
    // Moving an element takes the focus off it.
    const handle = event.currentTarget;
    requestAnimationFrame(() => handle.focus());
  };

  return {
    order,
    dragging,
    start,
    step,
    item: (id: string) => ({ "data-sort-group": group, "data-sort-id": id }),
  };
}

type Sortable = Pick<ReturnType<typeof useSortable>, "dragging" | "start" | "step">;

/** Lifts whatever is being dragged off the page. */
export const lifted = (sort: Pick<Sortable, "dragging">, id: string) =>
  sort.dragging === id && "relative z-10 opacity-80 ring-2 ring-accent";

export function Grip({ sort, id, className }: { sort: Sortable; id: string; className?: string }) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      title={t.common.dragToOrder}
      aria-label={t.common.dragToOrder}
      onPointerDown={(event) => sort.start(id, event)}
      onKeyDown={(event) => sort.step(id, event)}
      className={cn(
        "-ms-1 shrink-0 cursor-grab touch-none rounded-md py-1 text-muted/60 transition hover:text-ink",
        sort.dragging === id && "cursor-grabbing text-accent",
        className,
      )}
    >
      <GripVertical className="size-4" />
    </button>
  );
}
