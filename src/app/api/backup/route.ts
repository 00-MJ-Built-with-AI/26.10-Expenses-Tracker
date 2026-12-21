import { buildBackup, restoreBackup, validateBackup } from "@/lib/backup";
import { getContext, requireOwner } from "@/lib/workspace";
import { backupFileName } from "@/lib/backup-name";

/** Download a complete backup of the current workspace. */
export async function GET() {
  const { workspace } = await getContext();
  const backup = await buildBackup(workspace.id);

  return new Response(JSON.stringify(backup), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${backupFileName(new Date())}"`,
      "Cache-Control": "no-store",
    },
  });
}

/**
 * Restore from an uploaded backup, replacing everything in the workspace.
 *
 * Owner-only: this erases every record, so it isn't something an editor —
 * let alone a viewer — should be able to trigger.
 */
export async function POST(request: Request) {
  const { workspace } = await requireOwner();

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "Choose a backup file." }, { status: 400 });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    return Response.json({ error: "That file isn't valid JSON." }, { status: 400 });
  }

  if (!validateBackup(parsed)) {
    return Response.json(
      { error: "That doesn't look like a Masareef backup, or it's from a newer version." },
      { status: 422 },
    );
  }

  try {
    return Response.json({ summary: await restoreBackup(workspace.id, parsed) });
  } catch (error) {
    console.error("restore failed", error);
    return Response.json(
      { error: "The restore didn't complete, so nothing was changed. Your data is as it was." },
      { status: 500 },
    );
  }
}
