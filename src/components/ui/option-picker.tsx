"use client";

import { Check } from "lucide-react";
import { Sheet } from "./sheet";
import { IconBadge } from "./icon";
import { cn } from "@/lib/cn";

export type Option = {
  id: string;
  label: string;
  icon?: string | null;
  color?: string | null;
  /** Optional heading this option sits under, e.g. its parent category. */
  group?: string | null;
  hint?: string | null;
};

/**
 * A full-height list picker. Deliberately a separate sheet rather than a native
 * <select>: the lists here are long, grouped, and want icons and colours.
 */
export function OptionPicker({
  open,
  onClose,
  title,
  options,
  selectedId,
  onSelect,
  allowNone,
  noneLabel = "None",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  options: Option[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  allowNone?: boolean;
  noneLabel?: string;
}) {
  const groups = options.reduce<Map<string, Option[]>>((acc, option) => {
    const key = option.group ?? "";
    if (!acc.has(key)) acc.set(key, []);
    acc.get(key)!.push(option);
    return acc;
  }, new Map());

  const choose = (id: string | null) => {
    onSelect(id);
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={title} className="h-[80vh] md:h-[70vh]">
      <div className="p-2">
        {allowNone && (
          <Row label={noneLabel} selected={selectedId === null} onClick={() => choose(null)} muted />
        )}

        {[...groups.entries()].map(([group, items]) => (
          <div key={group}>
            {group && (
              <div className="px-3 pb-1 pt-4 text-xs font-medium uppercase tracking-wide text-muted">
                {group}
              </div>
            )}
            {items.map((option) => (
              <Row
                key={option.id}
                label={option.label}
                hint={option.hint}
                icon={option.icon}
                color={option.color}
                selected={option.id === selectedId}
                onClick={() => choose(option.id)}
              />
            ))}
          </div>
        ))}

        {options.length === 0 && (
          <p className="px-3 py-8 text-center text-sm text-muted">Nothing to choose from yet.</p>
        )}
      </div>
    </Sheet>
  );
}

function Row({
  label,
  hint,
  icon,
  color,
  selected,
  onClick,
  muted,
}: {
  label: string;
  hint?: string | null;
  icon?: string | null;
  color?: string | null;
  selected: boolean;
  onClick: () => void;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start transition",
        selected ? "bg-accent-soft" : "active:bg-surface2",
      )}
    >
      {icon !== undefined && !muted && <IconBadge name={icon} color={color} size="sm" />}
      <span className={cn("min-w-0 flex-1 truncate", muted && "text-muted")}>
        {label}
        {hint && <span className="ms-2 text-xs text-muted">{hint}</span>}
      </span>
      {selected && <Check className="size-5 shrink-0 text-accent" />}
    </button>
  );
}
