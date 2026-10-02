"use client";

import { Icon, ICON_NAMES } from "@/components/ui/icon";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/cn";

/** A fixed palette — free-form colour input produces unreadable lists. */
export const PALETTE = [
  "#6c7fff", "#4caf7d", "#e05c5c", "#f0a500", "#8b5cf6",
  "#ef5da8", "#14b8a6", "#3b82f6", "#22c55e", "#8b90b8",
];

export function AppearancePicker({
  icon,
  color,
  onIconChange,
  onColorChange,
}: {
  icon: string;
  color: string;
  onIconChange: (icon: string) => void;
  onColorChange: (color: string) => void;
}) {
  const { t } = useI18n();

  return (
    <div className="flex flex-col gap-3">
      <div>
        <span className="label">{t.common.color}</span>
        <div className="flex flex-wrap gap-2">
          {PALETTE.map((swatch) => (
            <button
              key={swatch}
              type="button"
              aria-label={swatch}
              onClick={() => onColorChange(swatch)}
              style={{ backgroundColor: swatch }}
              className={cn(
                "size-8 rounded-full transition",
                color === swatch ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : "opacity-70",
              )}
            />
          ))}
        </div>
      </div>

      <div>
        <span className="label">{t.common.icon}</span>
        <div className="no-scrollbar grid max-h-40 grid-cols-8 gap-1 overflow-y-auto">
          {ICON_NAMES.map((name) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              onClick={() => onIconChange(name)}
              className={cn(
                "flex aspect-square items-center justify-center rounded-lg transition",
                icon === name ? "bg-accent text-white" : "bg-surface2 text-muted",
              )}
            >
              <Icon name={name} className="size-4" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
