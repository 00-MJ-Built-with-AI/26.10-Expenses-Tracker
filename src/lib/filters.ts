/**
 * Transaction filters.
 *
 * Filters live in the URL, so a filtered view can be bookmarked, reloaded or
 * shared — and so the CSV export can reuse the exact same query by reading the
 * same parameters. One parser, one `where` clause, no chance of the export
 * disagreeing with what's on screen.
 */

import { isPlainDate, type PlainDate } from "./dates";
import { parseAmount } from "./money";
import { TRANSACTION_TYPES, type TransactionType } from "./enums";

/** Sentinel meaning "records with no area/category at all". */
export const NONE = "none";

export type TransactionFilters = {
  q: string | null;
  from: PlainDate | null;
  to: PlainDate | null;
  type: TransactionType | null;
  areaId: string | null;
  categoryId: string | null;
  accountId: string | null;
  /** Minor units. */
  min: number | null;
  max: number | null;
};

type RawParams = Record<string, string | string[] | undefined>;

/**
 * Whether paid entries are on screen. Off unless ticked: Activity is first a
 * list of what's still to pay. Transfers and adjustments are never "due", so
 * asking for those can only mean the recorded ones.
 */
export function showsPaid(params: RawParams, filters: TransactionFilters): boolean {
  return single(params.paid) === "1" || filters.type === "transfer" || filters.type === "adjustment";
}

export const EMPTY_FILTERS: TransactionFilters = {
  q: null, from: null, to: null, type: null,
  areaId: null, categoryId: null, accountId: null, min: null, max: null,
};

function single(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

export function parseFilters(params: RawParams, currency: string): TransactionFilters {
  const type = single(params.type);
  const from = single(params.from);
  const to = single(params.to);
  const min = single(params.min);
  const max = single(params.max);

  return {
    q: single(params.q),
    from: from && isPlainDate(from) ? from : null,
    to: to && isPlainDate(to) ? to : null,
    type: type && TRANSACTION_TYPES.includes(type as TransactionType) ? (type as TransactionType) : null,
    areaId: single(params.area),
    categoryId: single(params.category),
    accountId: single(params.account),
    min: min ? parseAmount(min, currency) : null,
    max: max ? parseAmount(max, currency) : null,
  };
}

/** Turn filters back into a query string, dropping anything unset. */
export function filtersToQuery(filters: Partial<Record<string, string | number | null>>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === null || value === undefined || value === "") continue;
    params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

/**
 * Prisma `where` for a workspace's transactions.
 *
 * SQLite's LIKE is already case-insensitive for ASCII, and Arabic has no case,
 * so no `mode: "insensitive"` is needed (it isn't supported on SQLite anyway).
 */
export function buildWhere(workspaceId: string, filters: TransactionFilters) {
  const where: Record<string, unknown> = { workspaceId };

  if (filters.type) where.type = filters.type;

  // The literal "none" selects the untagged bucket — what the Groups view links
  // to when you tap "Uncategorised". Without it, that row would be a dead end.
  if (filters.areaId) where.areaId = filters.areaId === NONE ? null : filters.areaId;
  if (filters.categoryId) where.categoryId = filters.categoryId === NONE ? null : filters.categoryId;

  if (filters.accountId) {
    // A transfer touches two accounts; filtering by account should find it from
    // either side.
    where.OR = [{ accountId: filters.accountId }, { toAccountId: filters.accountId }];
  }

  if (filters.from || filters.to) {
    where.date = {
      ...(filters.from ? { gte: filters.from } : {}),
      ...(filters.to ? { lte: filters.to } : {}),
    };
  }

  if (filters.min != null || filters.max != null) {
    where.amount = {
      ...(filters.min != null ? { gte: filters.min } : {}),
      ...(filters.max != null ? { lte: filters.max } : {}),
    };
  }

  if (filters.q) {
    where.AND = [
      {
        OR: [
          { payee: { contains: filters.q } },
          { note: { contains: filters.q } },
          // The names a row is actually shown under, when it has no payee.
          { plan: { OR: [{ title: { contains: filters.q } }, { titleAr: { contains: filters.q } }] } },
          { category: { OR: [{ name: { contains: filters.q } }, { nameAr: { contains: filters.q } }] } },
        ],
      },
    ];
  }

  return where;
}

export function activeFilterCount(filters: TransactionFilters): number {
  return Object.values(filters).filter((value) => value !== null).length;
}
