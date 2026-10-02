import path from "node:path";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

/**
 * Where receipt files live.
 *
 * Two drivers behind one interface, chosen by environment variable:
 *
 *   - **local disk** (default) — an `uploads/` folder next to the database.
 *     Perfect on your own machine, impossible on a serverless host, where the
 *     filesystem is read-only and wiped between requests.
 *   - **S3-compatible** — used the moment `S3_BUCKET` is set. Works with AWS S3,
 *     Cloudflare R2, Supabase Storage and MinIO; they differ only in `S3_ENDPOINT`.
 *
 * Deploying therefore means setting environment variables, not editing code.
 *
 * Files are never served from a public URL. Everything goes through
 * `/api/attachments/[id]`, which checks the workspace first — so keep the
 * bucket private.
 */

const UPLOAD_DIR = path.join(process.cwd(), "uploads");

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB

export const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/gif",
  "application/pdf",
]);

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/heic": ".heic",
  "image/gif": ".gif",
  "application/pdf": ".pdf",
};

/**
 * `get` returns `Uint8Array<ArrayBuffer>` rather than plain `Uint8Array`: a
 * bare Uint8Array may be backed by a SharedArrayBuffer, which isn't a valid
 * Response body. Both drivers copy into a fresh buffer, so this is accurate.
 */
type StorageDriver = {
  put(data: ArrayBuffer, key: string, mimeType: string): Promise<void>;
  get(key: string): Promise<Uint8Array<ArrayBuffer> | null>;
  remove(key: string): Promise<void>;
};

// ─────────────────────────────────────────────────────────────
// Local disk
// ─────────────────────────────────────────────────────────────

/** Refuses any key that tries to climb out of the upload directory. */
function safeLocalPath(key: string): string | null {
  const resolved = path.resolve(UPLOAD_DIR, key);
  const base = path.resolve(UPLOAD_DIR);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) return null;
  return resolved;
}

const localDriver: StorageDriver = {
  async put(data, key) {
    const target = safeLocalPath(key);
    if (!target) throw new Error("Invalid storage key.");
    await mkdir(UPLOAD_DIR, { recursive: true });
    await writeFile(target, Buffer.from(data));
  },

  async get(key) {
    const target = safeLocalPath(key);
    if (!target) return null;
    const file = await readFile(target).catch(() => null);
    return file ? new Uint8Array(file) : null;
  },

  async remove(key) {
    const target = safeLocalPath(key);
    if (!target) return;
    // A missing file shouldn't block deleting the database row.
    await unlink(target).catch(() => {});
  },
};

// ─────────────────────────────────────────────────────────────
// S3-compatible
// ─────────────────────────────────────────────────────────────

const s3Config = {
  bucket: process.env.S3_BUCKET,
  region: process.env.S3_REGION ?? "auto",
  endpoint: process.env.S3_ENDPOINT,
  accessKeyId: process.env.S3_ACCESS_KEY_ID,
  secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
  prefix: process.env.S3_PREFIX ?? "receipts/",
};

export const usingObjectStorage = !!s3Config.bucket;

/**
 * The SDK is imported lazily so it's never loaded — or even evaluated — when
 * running on local disk, which is the common case.
 */
async function s3Client() {
  const { S3Client } = await import("@aws-sdk/client-s3");
  return new S3Client({
    region: s3Config.region,
    ...(s3Config.endpoint ? { endpoint: s3Config.endpoint, forcePathStyle: true } : {}),
    ...(s3Config.accessKeyId && s3Config.secretAccessKey
      ? {
          credentials: {
            accessKeyId: s3Config.accessKeyId,
            secretAccessKey: s3Config.secretAccessKey,
          },
        }
      : {}),
  });
}

const objectKey = (key: string) => `${s3Config.prefix}${key}`;

const s3Driver: StorageDriver = {
  async put(data, key, mimeType) {
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    const client = await s3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: s3Config.bucket,
        Key: objectKey(key),
        Body: new Uint8Array(data),
        ContentType: mimeType,
      }),
    );
  },

  async get(key) {
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    const client = await s3Client();
    try {
      const result = await client.send(
        new GetObjectCommand({ Bucket: s3Config.bucket, Key: objectKey(key) }),
      );
      const bytes = await result.Body?.transformToByteArray();
      return bytes ? new Uint8Array(bytes) : null;
    } catch {
      return null;
    }
  },

  async remove(key) {
    const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
    const client = await s3Client();
    await client
      .send(new DeleteObjectCommand({ Bucket: s3Config.bucket, Key: objectKey(key) }))
      .catch(() => {});
  },
};

const driver: StorageDriver = usingObjectStorage ? s3Driver : localDriver;

// ─────────────────────────────────────────────────────────────
// Public API — the rest of the app only ever sees a `storageKey`
// ─────────────────────────────────────────────────────────────

/** Stores the file and returns the key to save on the Attachment row. */
export async function storeFile(data: ArrayBuffer, mimeType: string): Promise<string> {
  const key = `${randomUUID()}${EXTENSIONS[mimeType] ?? ""}`;
  await driver.put(data, key, mimeType);
  return key;
}

export async function readStoredFile(key: string): Promise<Uint8Array<ArrayBuffer> | null> {
  return driver.get(key);
}

export async function deleteStoredFile(key: string): Promise<void> {
  await driver.remove(key);
}
