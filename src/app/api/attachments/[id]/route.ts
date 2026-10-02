import { db } from "@/lib/db";
import { getWorkspace } from "@/lib/workspace";
import { deleteStoredFile, readStoredFile } from "@/lib/storage";

/**
 * Serves a receipt. Going through a route rather than a public folder means the
 * workspace is checked on every read, so a leaked URL is not a leaked receipt.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, workspace] = await Promise.all([params, getWorkspace()]);

  const attachment = await db.attachment.findFirst({
    where: { id, workspaceId: workspace.id },
  });
  if (!attachment) return new Response("Not found", { status: 404 });

  const file = await readStoredFile(attachment.storageKey);
  if (!file) return new Response("Not found", { status: 404 });

  // Wrapped in a Blob because a Uint8Array may be backed by a SharedArrayBuffer,
  // which isn't a valid Response body type.
  return new Response(new Blob([file]), {
    headers: {
      "Content-Type": attachment.mimeType,
      "Content-Disposition": `inline; filename="${encodeURIComponent(attachment.fileName)}"`,
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, workspace] = await Promise.all([params, getWorkspace()]);

  const attachment = await db.attachment.findFirst({
    where: { id, workspaceId: workspace.id },
    select: { id: true, storageKey: true },
  });
  if (!attachment) return new Response("Not found", { status: 404 });

  await db.attachment.delete({ where: { id: attachment.id } });
  await deleteStoredFile(attachment.storageKey);

  return Response.json({ ok: true });
}
