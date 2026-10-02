/**
 * Orchestrates the export/import round-trip test end to end:
 *
 *   npm run check:migration
 *
 * It builds a fixture in one throwaway database, exports it, imports it into a
 * second throwaway database, verifies the result, and deletes everything it
 * made. Your real database is never touched — the temporary ones are addressed
 * by overriding DATABASE_URL per step.
 */

import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import path from "node:path";

const SOURCE = "file:./mig-check-src.db";
const TARGET = "file:./mig-check-dst.db";
const DUMP = "mig-check.json";

const artefacts = ["mig-check-src.db", "mig-check-dst.db", DUMP];

/**
 * A single command string rather than execFile with an args array: on Windows
 * `npx` is a .cmd, which Node refuses to spawn without a shell, and passing
 * separate args *with* a shell is deprecated. Every command here is a fixed
 * literal — nothing is interpolated from input.
 */
function run(command: string, databaseUrl: string) {
  execSync(command, {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });
}

function cleanUp() {
  for (const file of artefacts) {
    rmSync(path.join(process.cwd(), file), { force: true });
  }
}

try {
  cleanUp();

  console.log("\n1/4  Creating the source database and its fixture");
  run("npx prisma migrate deploy", SOURCE);
  run("npx tsx scripts/check-migration.ts fixture", SOURCE);

  console.log("\n2/4  Exporting");
  run(`npx tsx scripts/db-export.ts ${DUMP}`, SOURCE);

  console.log("\n3/4  Importing into a fresh database");
  run("npx prisma migrate deploy", TARGET);
  run(`npx tsx scripts/db-import.ts ${DUMP}`, TARGET);

  console.log("\n4/4  Verifying");
  run("npx tsx scripts/check-migration.ts verify", TARGET);
} catch {
  cleanUp();
  console.error("\nMigration round-trip FAILED.\n");
  process.exit(1);
}

cleanUp();
console.log("Round trip clean — temporary databases removed.\n");
