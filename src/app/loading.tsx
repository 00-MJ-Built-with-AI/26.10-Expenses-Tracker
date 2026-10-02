/**
 * Skeleton shown while a page's data loads. Shapes roughly match the real
 * content so the layout doesn't jump when it arrives — a spinner in the middle
 * of the screen tells you nothing about what's coming.
 */
export default function Loading() {
  return (
    <div className="flex animate-pulse flex-col gap-6 pb-6" aria-hidden>
      <div className="h-7 w-32 rounded-lg bg-surface2" />

      <div className="h-40 rounded-2xl bg-surface2" />

      <div className="flex flex-col gap-2">
        <div className="h-4 w-24 rounded bg-surface2" />
        <div className="h-16 rounded-2xl bg-surface2" />
        <div className="h-16 rounded-2xl bg-surface2" />
        <div className="h-16 rounded-2xl bg-surface2" />
      </div>
    </div>
  );
}
