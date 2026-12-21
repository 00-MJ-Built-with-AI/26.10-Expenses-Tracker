"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { PickerData } from "@/lib/queries";
import { QuickAddSheet } from "./quick-add-sheet";

type OpenOptions = {
  type?: "expense" | "income" | "transfer";
  /** Pre-select where the money comes from. */
  accountId?: string;
};

type QuickAddValue = {
  open: (options?: OpenOptions) => void;
  close: () => void;
};

const QuickAddContext = createContext<QuickAddValue | null>(null);

/**
 * Areas, accounts and categories are fetched once in the root layout. Exposing
 * them here lets any client component (the transaction editor, plan forms)
 * render its pickers without another round trip.
 */
const PickerDataContext = createContext<PickerData | null>(null);

export function usePickerData(): PickerData {
  const data = useContext(PickerDataContext);
  if (!data) throw new Error("usePickerData must be used inside <QuickAddProvider>");
  return data;
}

/**
 * Holds the add sheet at the root so it can be opened from anywhere — the nav
 * button, an empty state, a "repeat this" action — without each caller having
 * to own the sheet's state or re-fetch the pickers.
 */
export function QuickAddProvider({ data, children }: { data: PickerData; children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean } & OpenOptions>({
    open: false,
    type: "expense",
  });

  const open = useCallback((options?: OpenOptions) => {
    setState({ open: true, type: options?.type ?? "expense", accountId: options?.accountId });
  }, []);

  const close = useCallback(() => {
    setState((previous) => ({ ...previous, open: false }));
  }, []);

  const value = useMemo<QuickAddValue>(() => ({ open, close }), [open, close]);

  return (
    <QuickAddContext.Provider value={value}>
      <PickerDataContext.Provider value={data}>{children}</PickerDataContext.Provider>
      <QuickAddSheet
        // Remounting on each open resets every field without a pile of effects.
        key={state.open ? "open" : "closed"}
        open={state.open}
        initialType={state.type ?? "expense"}
        initialAccountId={state.accountId}
        onClose={close}
        data={data}
      />
    </QuickAddContext.Provider>
  );
}

export function useQuickAdd(): QuickAddValue {
  const value = useContext(QuickAddContext);
  if (!value) throw new Error("useQuickAdd must be used inside <QuickAddProvider>");
  return value;
}
