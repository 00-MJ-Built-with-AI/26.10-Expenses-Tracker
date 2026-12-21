/**
 * Runs a check script against a throwaway database:
 *
 *   npm run check:backup
 *   npm run check:history
 *   npm run check:my-backup
 *
 * Your real database is never touched — the temporary one is addressed by
 * overriding DATABASE_URL for the child processes, and deleted afterwards
 * whether the check passes or fails.
 */

import { execSync } from "node:child_process";
import { copyFileSync, rmSync } from "node:fs";
import path from "node:path";

const script =
  process.argv[2] === "history"
    ? "check-history"
    : process.argv[2] === "mine"
      ? "check-my-backup"
      : "check-backup";
/** This one checks your own records, so it starts from a copy of them. */
const usesRealData = script === "check-my-backup";
// One database per check, so they can run at the same time.
const SCRATCH = `file:./${script}.db`;

const artefacts = [`${script}.db`, `${script}.db-journal`];

/**
 * A single command string rather than execFile with an args array: on Windows
 * `npx` is a .cmd, which Node refuses to spawn without a shell, and passing
 * separate args *with* a shell is deprecated. Every command here is one
 * of a fixed set — nothing from the command line reaches the shell.
 */
function run(command: string) {
  execSync(command, {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: SCRATCH, THROWAWAY_COPY: "1" },
  });
}

function cleanUp() {
  for (const file of artefacts) {
    rmSync(path.join(process.cwd(), file), { force: true });
  }
}

try {
  cleanUp();

  console.log("\nCreating a throwaway database");
  if (usesRealData) copyFileSync("dev.db", artefacts[0]);
  run("npx prisma migrate deploy");

  run(`npx tsx scripts/${script}.ts`);
} catch {
  cleanUp();
  console.error(`\n${script} FAILED.\n`);
  process.exit(1);
}

cleanUp();
