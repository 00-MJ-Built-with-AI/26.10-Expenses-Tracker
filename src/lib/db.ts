import path from "node:path";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
// Relative rather than aliased so plain tsx scripts (seed, checks) can import
// this module without needing tsconfig path resolution.
import { PrismaClient } from "../generated/prisma/client";

/**
 * Prisma 7 resolves a relative `file:` URL against the directory holding
 * prisma.config.ts — the project root — so dev.db lives at the root, not in
 * prisma/. Resolving it to an absolute path here means the app opens the same
 * file the migrations wrote to, whatever directory the process was started from.
 * A getting-this-wrong bug is silent: you get a second, empty database.
 */
function resolveDatabaseUrl(raw: string): string {
  if (!raw.startsWith("file:")) return raw;
  const filePath = raw.slice("file:".length);
  if (filePath === ":memory:" || path.isAbsolute(filePath)) return filePath;
  // turbopackIgnore: the bundler can't see through cwd and would otherwise pull
  // the whole project folder into the server output. This branch only runs for
  // local SQLite; a deployed Postgres URL returns above.
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), filePath);
}

function createClient(): PrismaClient {
  const url = resolveDatabaseUrl(process.env.DATABASE_URL ?? "file:./dev.db");
  const adapter = new PrismaBetterSqlite3({ url });
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

// Next's dev server re-evaluates modules on every hot reload; without this the
// process accumulates a new connection pool each time until SQLite locks up.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db: PrismaClient = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
