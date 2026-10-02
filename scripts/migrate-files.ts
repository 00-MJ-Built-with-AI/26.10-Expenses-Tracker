/**
 * Copies receipt files from the local `uploads/` folder into the configured
 * object storage, keeping the same keys so the existing Attachment rows stay
 * valid.
 *
 *   npm run db:migrate-files
 *
 * Requires S3_BUCKET (and credentials) to be set. Reads from disk and writes to
 * the bucket directly rather than going through lib/storage.ts, because that
 * module deliberately activates only one driver at a time.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import "dotenv/config";

import { db } from "../src/lib/db";

const UPLOAD_DIR = path.join(process.cwd(), "uploads");
const PREFIX = process.env.S3_PREFIX ?? "receipts/";

async function main() {
  const bucket = process.env.S3_BUCKET;
  if (!bucket) {
    console.error(
      "S3_BUCKET is not set. Configure object storage first — see DEPLOYING.md.",
    );
    process.exit(1);
  }

  const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
  const client = new S3Client({
    region: process.env.S3_REGION ?? "auto",
    ...(process.env.S3_ENDPOINT
      ? { endpoint: process.env.S3_ENDPOINT, forcePathStyle: true }
      : {}),
    ...(process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
      ? {
          credentials: {
            accessKeyId: process.env.S3_ACCESS_KEY_ID,
            secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
          },
        }
      : {}),
  });

  const attachments = await db.attachment.findMany({
    select: { id: true, storageKey: true, mimeType: true, fileName: true },
  });

  if (attachments.length === 0) {
    console.log("No receipts to move.");
    return;
  }

  let moved = 0;
  const missing: string[] = [];

  for (const attachment of attachments) {
    const source = path.join(UPLOAD_DIR, attachment.storageKey);
    const data = await readFile(source).catch(() => null);

    if (!data) {
      missing.push(attachment.fileName);
      continue;
    }

    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: `${PREFIX}${attachment.storageKey}`,
        Body: new Uint8Array(data),
        ContentType: attachment.mimeType,
      }),
    );
    moved += 1;
  }

  console.log(`Moved ${moved}/${attachments.length} receipt(s) to ${bucket}.`);
  if (missing.length > 0) {
    console.log(`Missing locally (skipped): ${missing.join(", ")}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
