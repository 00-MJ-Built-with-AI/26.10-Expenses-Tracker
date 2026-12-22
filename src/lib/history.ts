/**
 * Change history and undo.
 *
 * Every action that writes runs inside `withHistory`, which photographs the
 * workspace's rows before and after and stores the difference. That is less
 * clever than having each action declare what it touched, and deliberately so:
 * paying one installment writes a transaction, an occurrence and sometimes the
 * plan's status, and a list of "things this action changes" that forgets one of
 * them produces an undo that half-works — worse than no undo at all.
 *
 * Undoing is itself recorded, so an undo can be undone.
 */

import { db } from "./db";

/** Parents before children — the order rows can be created in. */
export const TRACKED = [
  "Area",
  "Category",
  "Account",
  "Person",
  "Plan",
  "Transaction",
  "Occurrence",
  "DebtEntry",
  "Budget",
  "Template",
  "Attachment",
] as const;
export type TrackedEntity = (typeof TRACKED)[number];

export type Verb = "create" | "update" | "delete" | "pay" | "undo";

type Row = Record<string, unknown> & { id: string };
type Snapshot = Map<TrackedEntity, Map<string, Row>>;

type Delegate = {
  findMany(args: unknown): Promise<Row[]>;
  create(args: unknown): Promise<unknown>;
  update(args: unknown): Promise<unknown>;
  deleteMany(args: unknown): Promise<unknown>;
};

type Client = Pick<typeof db, "area">;

function delegate(client: Client, entity: TrackedEntity): Delegate {
  const key = entity[0].toLowerCase() + entity.slice(1);
  return (client as unknown as Record<string, Delegate>)[key];
}

/** How many actions to remember. Beyond this the oldest are dropped. */
const KEEP = 2000;

async function snapshot(workspaceId: string, client: Client = db): Promise<Snapshot> {
  const result: Snapshot = new Map();
  for (const entity of TRACKED) {
    const rows = await delegate(client, entity).findMany({ where: { workspaceId } });
    result.set(entity, new Map(rows.map((row) => [row.id, row])));
  }
  return result;
}

/** Row contents, ignoring `updatedAt` — a touched-but-identical row is no change. */
function contents(row: Row): string {
  const { updatedAt, ...rest } = row;
  void updatedAt;
  return JSON.stringify(rest);
}

type Difference = { entity: TrackedEntity; rowId: string; before: Row | null; after: Row | null };

function diff(before: Snapshot, after: Snapshot): Difference[] {
  const out: Difference[] = [];
  for (const entity of TRACKED) {
    const old = before.get(entity)!;
    const now = after.get(entity)!;
    for (const [rowId, row] of old) {
      const next = now.get(rowId);
      if (!next) out.push({ entity, rowId, before: row, after: null });
      else if (contents(row) !== contents(next)) out.push({ entity, rowId, before: row, after: next });
    }
    for (const [rowId, row] of now) {
      if (!old.has(rowId)) out.push({ entity, rowId, before: null, after: row });
    }
  }
  return out;
}

/** The best human name for a row, resolved against the snapshots it came from. */
function titleOf(change: Difference, before: Snapshot, after: Snapshot): string {
  const row = (change.after ?? change.before)!;
  const find = (entity: TrackedEntity, id: unknown) =>
    typeof id === "string" ? (after.get(entity)!.get(id) ?? before.get(entity)!.get(id)) : undefined;
  const text = (value: unknown) => (typeof value === "string" && value ? value : null);

  switch (change.entity) {
    case "Transaction":
      return (
        text(row.payee) ??
        text(find("Plan", row.planId)?.title) ??
        text(row.note) ??
        text(find("Category", row.categoryId)?.name) ??
        String(row.type)
      );
    case "Occurrence":
      return text(find("Plan", row.planId)?.title) ?? "";
    case "DebtEntry": {
      const person = text(find("Person", row.personId)?.name);
      return [person, text(row.note)].filter(Boolean).join(" · ");
    }
    case "Budget":
      return (
        text(find("Category", row.categoryId)?.name) ?? text(find("Area", row.areaId)?.name) ?? ""
      );
    case "Attachment":
      return text(row.fileName) ?? "";
    default:
      return text(row.name) ?? text(row.title) ?? "";
  }
}

type Options = {
  workspaceId: string;
  userId: string | null;
  verb: Verb;
  /** The kind of row the action is about; picks the headline from the rest. */
  entity: TrackedEntity;
  rowId?: string;
};

/**
 * Run a write and remember what it changed.
 *
 * Failed actions record nothing. A write that changed nothing records nothing
 * either, so pressing Save on an untouched form doesn't clutter the history.
 */
export async function withHistory<T extends { ok: boolean }>(
  options: Options,
  run: () => Promise<T>,
): Promise<T> {
  const before = await snapshot(options.workspaceId);
  const result = await run();
  if (!result.ok) return result;

  await store(options, before, await snapshot(options.workspaceId));
  return result;
}

async function store(options: Options, before: Snapshot, after: Snapshot) {
  const changes = diff(before, after);
  if (changes.length === 0) return;

  const own = changes.filter((change) => change.entity === options.entity);
  const headline = own.find((change) => change.rowId === options.rowId) ?? own[0] ?? changes[0];

  await db.changeSet.create({
    data: {
      workspaceId: options.workspaceId,
      userId: options.userId,
      verb: options.verb,
      entity: headline.entity,
      entityId: headline.rowId,
      title: titleOf(headline, before, after).slice(0, 200),
      items: {
        create: changes.map((change) => ({
          entity: change.entity,
          rowId: change.rowId,
          before: change.before ? JSON.stringify(change.before) : null,
          after: change.after ? JSON.stringify(change.after) : null,
        })),
      },
    },
  });

  const stale = await db.changeSet.findMany({
    where: { workspaceId: options.workspaceId },
    orderBy: { createdAt: "desc" },
    skip: KEEP,
    select: { id: true },
  });
  if (stale.length > 0) {
    await db.changeSet.deleteMany({ where: { id: { in: stale.map((set) => set.id) } } });
  }
}

const rowKey = (item: { entity: string; rowId: string }) => `${item.entity}:${item.rowId}`;

/**
 * Everything that has to be reversed to go back to before `changeSetId`.
 *
 * Usually just that one change. But if the same entry was changed again later,
 * those later changes sit on top of it and have to come off too — reverting
 * only the middle of a stack would mix two versions of a row that never existed
 * together. Walking forward once and collecting anything that shares a row with
 * what's already collected finds the whole stack.
 */
export async function undoPlan(workspaceId: string, changeSetId: string) {
  const target = await db.changeSet.findFirst({
    where: { id: changeSetId, workspaceId },
    include: { items: true },
  });
  if (!target) return null;

  const later = await db.changeSet.findMany({
    where: { workspaceId, createdAt: { gte: target.createdAt }, id: { not: target.id } },
    orderBy: { createdAt: "asc" },
    include: { items: true },
  });

  const touched = new Set(target.items.map(rowKey));
  const sets = [target];
  for (const set of later) {
    if (!set.items.some((item) => touched.has(rowKey(item)))) continue;
    sets.push(set);
    for (const item of set.items) touched.add(rowKey(item));
  }
  return sets;
}

const TIMESTAMPS = ["createdAt", "updatedAt", "paidAt"];

function revive(json: string): Row {
  const row = JSON.parse(json) as Row;
  for (const key of TIMESTAMPS) {
    if (typeof row[key] === "string") row[key] = new Date(row[key] as string);
  }
  return row;
}

/** Put every row back to how it was before `changeSetId`. */
export async function undoTo(
  workspaceId: string,
  userId: string | null,
  changeSetId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sets = await undoPlan(workspaceId, changeSetId);
  if (!sets) return { ok: false, error: "Not found." };

  // Oldest first, and the first value seen wins: that is the state of the row
  // before any of these changes happened.
  const goal = new Map<string, { entity: TrackedEntity; rowId: string; row: Row | null }>();
  for (const set of sets) {
    for (const item of set.items) {
      const key = rowKey(item);
      if (goal.has(key)) continue;
      goal.set(key, {
        entity: item.entity as TrackedEntity,
        rowId: item.rowId,
        row: item.before ? revive(item.before) : null,
      });
    }
  }

  const before = await snapshot(workspaceId);
  const pick = (entity: TrackedEntity) => [...goal.values()].filter((g) => g.entity === entity);
  const exists = (entity: TrackedEntity, id: string) => before.get(entity)!.has(id);

  try {
    await db.$transaction(async (tx) => {
      // Bring back what's missing, parents first; then rewrite what's there;
      // then remove what shouldn't be, children first. Occurrences to be
      // removed go before anything else, because a rebuilt schedule reuses the
      // same positions and (planId, seq) is unique.
      const surplus = pick("Occurrence").filter((g) => !g.row).map((g) => g.rowId);
      await delegate(tx, "Occurrence").deleteMany({ where: { id: { in: surplus } } });

      const parentPlans: Array<{ id: string; parentPlanId: unknown }> = [];
      const parentCategories: Array<{ id: string; parentId: unknown }> = [];

      for (const entity of TRACKED) {
        for (const g of pick(entity)) {
          if (!g.row || exists(entity, g.rowId)) continue;
          const data = { ...g.row };
          // Opening the Plans screen tops up open-ended schedules, and those
          // rows aren't anyone's edit — but one may now hold this position.
          if (entity === "Occurrence") {
            await delegate(tx, entity).deleteMany({
              where: { planId: data.planId, seq: data.seq, status: "due" },
            });
          }
          // Self-references are linked afterwards, in case both ends are new.
          if (entity === "Plan" && data.parentPlanId) {
            parentPlans.push({ id: g.rowId, parentPlanId: data.parentPlanId });
            data.parentPlanId = null;
          }
          if (entity === "Category" && data.parentId) {
            parentCategories.push({ id: g.rowId, parentId: data.parentId });
            data.parentId = null;
          }
          await delegate(tx, entity).create({ data });
        }
      }
      for (const { id, ...data } of parentPlans) await delegate(tx, "Plan").update({ where: { id }, data });
      for (const { id, ...data } of parentCategories) {
        await delegate(tx, "Category").update({ where: { id }, data });
      }

      for (const entity of TRACKED) {
        for (const g of pick(entity)) {
          if (!g.row || !exists(entity, g.rowId)) continue;
          const { id, ...data } = g.row;
          await delegate(tx, entity).update({ where: { id }, data });
        }
      }

      for (const entity of [...TRACKED].reverse()) {
        if (entity === "Occurrence") continue;
        const ids = pick(entity).filter((g) => !g.row).map((g) => g.rowId);
        if (ids.length > 0) await delegate(tx, entity).deleteMany({ where: { id: { in: ids } } });
      }
    });
  } catch (error) {
    console.error("undo failed", error);
    // The transaction rolled back, so nothing is half-undone.
    return { ok: false, error: "Something added later still depends on this, so it can't be undone." };
  }

  const target = sets[0];
  await store(
    { workspaceId, userId, verb: "undo", entity: target.entity as TrackedEntity },
    before,
    await snapshot(workspaceId),
  );
  return { ok: true };
}

// ─────────────────────────────────────────────────────────────
// Reading it back
// ─────────────────────────────────────────────────────────────

/** Fields worth showing, per kind of row. Everything else is bookkeeping. */
const VISIBLE: Partial<Record<TrackedEntity, string[]>> = {
  Transaction: ["type", "amount", "date", "accountId", "toAccountId", "categoryId", "areaId", "payee", "note"],
  Plan: [
    "title", "amount", "accountId", "categoryId", "areaId", "startDate", "endDate", "count",
    "totalAmount", "downPayment", "status", "isSubscription", "freq", "interval",
  ],
  Occurrence: ["status", "dueDate", "plannedAmount"],
  DebtEntry: [
    "personId", "direction", "amount", "settledAmount", "date", "dueDate", "settledDate",
    "accountId", "areaId", "note", "sortOrder",
  ],
  Account: ["name", "shortName", "openingBalance", "creditLimit", "statementDay", "dueDay", "payFromAccountId", "archived", "sortOrder"],
  Area: ["name", "archived", "sortOrder"],
  Category: ["name", "parentId", "archived", "sortOrder"],
  Person: ["name", "phone", "sortOrder"],
  Budget: ["amount"],
  Template: ["title", "amount"],
};

const MONEY = new Set([
  "amount", "plannedAmount", "totalAmount", "downPayment", "settledAmount", "openingBalance", "creditLimit",
]);
const DATES = new Set(["date", "dueDate", "settledDate", "startDate", "endDate"]);
const REFERENCES: Record<string, TrackedEntity> = {
  accountId: "Account",
  toAccountId: "Account",
  payFromAccountId: "Account",
  categoryId: "Category",
  parentId: "Category",
  areaId: "Area",
  personId: "Person",
};

export type FieldValue =
  | { kind: "text"; value: string }
  | { kind: "money"; value: number; currency: string | null }
  | { kind: "date"; value: string }
  | null;

export type FieldChange = { field: string; before: FieldValue; after: FieldValue };

export type HistoryEntry = {
  id: string;
  at: string;
  verb: string;
  entity: string;
  title: string;
  who: string | null;
  /** What the headline row looked like, before → after. */
  fields: FieldChange[];
  /** How many other rows moved with it. */
  others: number;
};

/** The history, newest first — all of it, or only what touched one entry. */
export async function getHistory(
  workspaceId: string,
  options: { entity?: TrackedEntity; rowIds?: string[]; take?: number } = {},
): Promise<HistoryEntry[]> {
  const sets = await db.changeSet.findMany({
    where: {
      workspaceId,
      ...(options.rowIds
        ? { items: { some: { entity: options.entity, rowId: { in: options.rowIds } } } }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: options.take ?? 50,
    include: { items: true },
  });
  if (sets.length === 0) return [];

  const [accounts, categories, areas, people, users] = await Promise.all([
    db.account.findMany({ where: { workspaceId }, select: { id: true, name: true, shortName: true } }),
    db.category.findMany({ where: { workspaceId }, select: { id: true, name: true } }),
    db.area.findMany({ where: { workspaceId }, select: { id: true, name: true } }),
    db.person.findMany({ where: { workspaceId }, select: { id: true, name: true } }),
    db.user.findMany({
      where: { id: { in: sets.map((set) => set.userId).filter((id): id is string => !!id) } },
      select: { id: true, name: true, email: true },
    }),
  ]);
  const names: Partial<Record<TrackedEntity, Map<string, string>>> = {
    Account: new Map(accounts.map((a) => [a.id, a.shortName || a.name])),
    Category: new Map(categories.map((c) => [c.id, c.name])),
    Area: new Map(areas.map((a) => [a.id, a.name])),
    Person: new Map(people.map((p) => [p.id, p.name])),
  };
  const userNames = new Map(users.map((user) => [user.id, user.name || user.email]));
  // Naming who did it only helps once there's more than one person to name.
  const members = await db.membership.count({ where: { workspaceId } });

  const value = (field: string, row: Row | null): FieldValue => {
    const raw = row?.[field];
    if (raw === null || raw === undefined || raw === "" || raw === false) return null;
    if (MONEY.has(field)) {
      return { kind: "money", value: Number(raw), currency: (row?.currency as string) ?? null };
    }
    if (DATES.has(field)) return { kind: "date", value: String(raw) };
    const reference = REFERENCES[field];
    if (reference) return { kind: "text", value: names[reference]?.get(String(raw)) ?? "—" };
    return { kind: "text", value: raw === true ? "✓" : String(raw) };
  };

  return sets.map((set) => {
    // From an entry's own screen, describe what happened to THAT entry, even
    // when the change was headlined by something else.
    const own = options.rowIds
      ? set.items.find((i) => i.entity === options.entity && options.rowIds!.includes(i.rowId))
      : undefined;
    const main =
      own ?? set.items.find((i) => i.entity === set.entity && i.rowId === set.entityId) ?? set.items[0];

    const before = main?.before ? (JSON.parse(main.before) as Row) : null;
    const after = main?.after ? (JSON.parse(main.after) as Row) : null;

    const fields = (VISIBLE[main?.entity as TrackedEntity] ?? [])
      // Where something sits is only news when it moved.
      .filter((field) => field !== "sortOrder" || (before && after))
      .filter((field) => JSON.stringify(before?.[field] ?? null) !== JSON.stringify(after?.[field] ?? null))
      .map((field) => ({ field, before: value(field, before), after: value(field, after) }))
      .filter((change) => change.before !== null || change.after !== null);

    return {
      id: set.id,
      at: set.createdAt.toISOString(),
      verb: set.verb,
      entity: set.entity,
      title: set.title,
      who: members > 1 && set.userId ? (userNames.get(set.userId) ?? null) : null,
      fields,
      others: Math.max(0, set.items.length - 1),
    };
  });
}
