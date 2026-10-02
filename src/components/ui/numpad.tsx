"use client";

import { useCallback, useRef } from "react";
import { Delete } from "lucide-react";
import { cn } from "@/lib/cn";
import { decimalsFor } from "@/lib/money";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/**
 * The amount is held as the literal string the user typed ("12.5") rather than
 * as a number, so that a trailing decimal point or a half-typed value survives
 * between keystrokes. It is converted to minor units only on save.
 */
export function useAmountKeys(currency: string) {
  const maxDecimals = decimalsFor(currency);

  // Stable identity so callers can safely list it as an effect dependency —
  // the keyboard handler in quick-add does exactly that.
  return useCallback(
    function press(current: string, key: string): string {
      if (key === "back") return current.slice(0, -1);
      if (key === "clear") return "";

      if (key === ".") {
        if (maxDecimals === 0 || current.includes(".")) return current;
        return current === "" ? "0." : `${current}.`;
      }

      const [whole, fraction] = current.split(".");
      if (fraction !== undefined && fraction.length >= maxDecimals) return current;
      // Stop people typing a number so long it overflows the integer amount limit.
      if (fraction === undefined && whole.replace("-", "").length >= 9) return current;
      if (current === "0" && key === "0") return current;
      if (current === "0" && key !== "0") return key;

      return current + key;
    },
    [maxDecimals],
  );
}

export function Numpad({
  value,
  onChange,
  currency,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  currency: string;
  className?: string;
}) {
  const press = useAmountKeys(currency);
  const hasDecimals = decimalsFor(currency) > 0;

  const handle = (key: string) => {
    // A short tap is confirmation enough; the buzz makes fast entry feel solid.
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(8);
    onChange(press(value, key));
  };

  return (
    <div className={cn("grid grid-cols-3 gap-2", className)}>
      {KEYS.map((key) => (
        <Key key={key} onPress={() => handle(key)}>
          {key}
        </Key>
      ))}

      <Key onPress={() => handle(".")} disabled={!hasDecimals}>
        .
      </Key>
      <Key onPress={() => handle("0")}>0</Key>
      <Key
        onPress={() => handle("back")}
        onLongPress={() => handle("clear")}
        aria-label="Backspace"
      >
        <Delete className="mx-auto size-6 flip-rtl" />
      </Key>
    </div>
  );
}

function Key({
  children,
  onPress,
  onLongPress,
  disabled,
  ...rest
}: {
  children: React.ReactNode;
  onPress: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  // A ref, not a local: the timer has to survive any re-render that lands
  // between pointerdown and pointerup, or the tap would be swallowed.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const startHold = () => {
    if (!onLongPress) return;
    timer.current = setTimeout(() => {
      onLongPress();
      timer.current = null;
    }, 450);
  };

  const endHold = (fired: boolean) => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
      // The long press already fired, so a tap only counts if the timer is
      // still pending.
      if (fired) onPress();
    }
  };

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={startHold}
      onPointerUp={() => (onLongPress ? endHold(true) : onPress())}
      onPointerLeave={() => endHold(false)}
      className="h-14 rounded-xl bg-surface2 text-2xl font-medium text-ink transition
                 active:scale-95 active:bg-accent-soft disabled:opacity-30
                 md:h-12 md:text-xl md:hover:bg-accent-soft"
      {...rest}
    >
      {children}
    </button>
  );
}
