"use client";

import { useEffect } from "react";
import { RotateCw, TriangleAlert } from "lucide-react";

/**
 * Catches a render or data error so a single bad page doesn't leave the user
 * staring at a blank screen. `reset()` retries the segment without a full
 * reload, which usually clears a transient database hiccup.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <TriangleAlert className="size-10 text-warn" />

      <div>
        <h1 className="text-lg font-semibold">Something went wrong</h1>
        <p className="mt-1 max-w-sm text-sm text-muted">
          Your data is safe — this screen just failed to load.
        </p>
      </div>

      {error.digest && (
        <code className="rounded-lg bg-surface2 px-2 py-1 text-xs text-muted" dir="ltr">
          {error.digest}
        </code>
      )}

      <button type="button" onClick={reset} className="btn-primary">
        <RotateCw className="size-4" />
        Try again
      </button>
    </main>
  );
}
