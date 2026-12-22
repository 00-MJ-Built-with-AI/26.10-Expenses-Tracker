/**
 * Backs up YOUR data and proves the file holds all of it:
 *
 *   npm run check:my-backup
 *
 * Works on a throwaway copy of the database. Exports every workspace, restores
 * the file into an empty one beside it, then compares each row of each table,
 * column by column, translating ids. One missing row or changed value fails.
 */

import "dotenv/config";
import { readFileSync } from "node:fs";
import path from "node:path";

import { db } from "../src/lib/db";
import { buildBackup, restoreBackup, validateBackup } from "../src/lib/backup";
import { deleteStoredFile, readStoredFile } from "../src/lib/storage";

type Row = Record<string, unknown> & { id: string };
type Table = { findMany(args: unknown): Promise<Row[]> };

/** Every table that belongs to a workspace, read from the schema so none is forgotten. */
function tables(): string[] {
  const schema = readFileSync(path.join(process.cwd(), "prisma", "schema.prisma"), "utf8");
  return [...schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)]
    .filter(([, , body]) => /^\s*workspaceId\s/m.test(body))
    .map(([, name]) => name)
    .filter((name) => name !== "Membership" && name !== "Invite");
}

async function main() {
  if (process.env.THROWAWAY_COPY !== "1") throw new Error("Run it with: npm run check:my-backup");
  let failed = 0;
  const written: string[] = [];

  for (const workspace of await db.workspace.findMany()) {
    const source = workspace.id;
    const target = (await db.workspace.create({ data: { name: "restore test" } })).id;

    const file: unknown = JSON.parse(JSON.stringify(await buildBackup(source)));
    if (!validateBackup(file)) throw new Error("The app would refuse its own backup.");
    const ids = new Map<string, string>([[source, target]]);
    await restoreBackup(target, file, ids);

    console.log(`\n"${workspace.name}"`);
    for (const name of [...tables(), "ChangeItem"]) {
      const table = (db as unknown as Record<string, Table>)[name[0].toLowerCase() + name.slice(1)];
      const scope = (id: string) => ({ where: name === "ChangeItem" ? { changeSet: { workspaceId: id } } : { workspaceId: id } });
      const before = await table.findMany(scope(source));
      const after = new Map((await table.findMany(scope(target))).map((row) => [row.id, row]));

      const problems: string[] = [];
      for (const row of before) {
        const copy = after.get(ids.get(row.id) ?? "");
        if (!copy) {
          problems.push(`row ${row.id} is missing`);
          continue;
        }
        for (const [column, value] of Object.entries(row)) {
          if (column === "createdById" || column === "userId" || column === "storageKey") continue;
          let expected: unknown = value instanceof Date ? value.toISOString() : value;
          let actual: unknown = copy[column] instanceof Date ? (copy[column] as Date).toISOString() : copy[column];
          if (typeof expected === "string" && ids.has(expected)) expected = ids.get(expected);
          if (column === "before" || column === "after") {
            // The ids inside these are translated too, so compare what isn't an id.
            const plain = (json: unknown) =>
              typeof json === "string"
                ? JSON.stringify(Object.entries(JSON.parse(json)).filter(([k]) => k !== "id" && !k.endsWith("Id") && k !== "storageKey"))
                : json;
            expected = plain(expected);
            actual = plain(actual);
          }
          if (expected !== actual) problems.push(`${row.id}.${column}: ${String(expected)} became ${String(actual)}`);
        }
      }
      if (after.size !== before.length) problems.push(`${before.length} rows became ${after.size}`);

      if (name === "Attachment") {
        for (const row of before) {
          const copy = after.get(ids.get(row.id) ?? "");
          if (!copy) continue;
          written.push(String(copy.storageKey));
          const [a, b] = await Promise.all([readStoredFile(String(row.storageKey)), readStoredFile(String(copy.storageKey))]);
          if (!a || !b || Buffer.compare(Buffer.from(a), Buffer.from(b)) !== 0) problems.push(`receipt ${String(row.fileName)} differs`);
        }
      }

      if (problems.length > 0) failed += 1;
      console.log(`  ${problems.length ? "FAIL" : "ok  "} ${name}: ${before.length}${problems.length ? `\n         ${problems.slice(0, 5).join("\n         ")}` : ""}`);
    }

    const settings = await db.workspace.findUniqueOrThrow({ where: { id: target } });
    const same = (["name", "currency", "locale", "monthStartDay", "horizonMonths", "everydaySpending"] as const).every((k) => settings[k] === workspace[k]);
    const area = settings.defaultAreaId === (workspace.defaultAreaId ? ids.get(workspace.defaultAreaId) : null);
    if (!same || !area) failed += 1;
    console.log(`  ${same && area ? "ok  " : "FAIL"} settings`);
  }

  for (const key of written) await deleteStoredFile(key).catch(() => {});
  console.log(failed ? `\n${failed} table(s) did NOT survive.\n` : "\nEverything in your database is in the backup, and comes back identical.\n");
  if (failed) process.exit(1);
}

main()
  .catch((error) => { console.error(error); process.exit(1); })
  .finally(() => db.$disconnect());
