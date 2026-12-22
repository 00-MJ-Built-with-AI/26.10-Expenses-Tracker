/**
 * Runs once, when the server starts. Only the built app keeps a daily backup:
 * a development server is often looking at a copy, and a copy's data has no
 * business in the backup folder.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV !== "production" || process.env.VERCEL) return;
  const { startDailyBackup } = await import("./lib/auto-backup");
  startDailyBackup();
}
