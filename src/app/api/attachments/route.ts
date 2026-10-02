import { db } from "@/lib/db";
import { getWorkspace } from "@/lib/workspace";
import { ALLOWED_MIME, MAX_UPLOAD_BYTES, storeFile } from "@/lib/storage";

/** Upload a receipt and attach it to a transaction. */
export async function POST(request: Request) {
  const workspace = await getWorkspace();

  const form = await request.formData();
  const transactionId = form.get("transactionId");
  const file = form.get("file");

  if (typeof transactionId !== "string" || !(file instanceof File)) {
    return Response.json({ error: "Missing file or transaction." }, { status: 400 });
  }

  if (!ALLOWED_MIME.has(file.type)) {
    return Response.json({ error: "Only images and PDFs are allowed." }, { status: 415 });
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return Response.json({ error: "That file is too large (max 8 MB)." }, { status: 413 });
  }

  const transaction = await db.transaction.findFirst({
    where: { id: transactionId, workspaceId: workspace.id },
    select: { id: true },
  });
  if (!transaction) return Response.json({ error: "Transaction not found." }, { status: 404 });

  const storageKey = await storeFile(await file.arrayBuffer(), file.type);

  const attachment = await db.attachment.create({
    data: {
      workspaceId: workspace.id,
      transactionId: transaction.id,
      fileName: file.name.slice(0, 200),
      mimeType: file.type,
      size: file.size,
      storageKey,
    },
    select: { id: true, fileName: true, mimeType: true, size: true },
  });

  return Response.json({ attachment });
}
