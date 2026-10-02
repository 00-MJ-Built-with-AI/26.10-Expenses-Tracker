/**
 * The schema deliberately stores these as plain strings so it stays portable
 * between SQLite and Postgres (SQLite has no native enums). This file is the
 * single source of truth for which values are legal.
 */

export const TRANSACTION_TYPES = ["expense", "income", "transfer", "adjustment"] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const ACCOUNT_TYPES = ["cash", "bank", "card", "wallet"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const CATEGORY_KINDS = ["expense", "income", "both"] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

export const PLAN_KINDS = ["recurring", "installment"] as const;
export type PlanKind = (typeof PLAN_KINDS)[number];

export const PLAN_STATUSES = ["active", "paused", "completed", "cancelled"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

/** `variable` means the stored amount is only an estimate used for forecasting. */
export const AMOUNT_MODES = ["fixed", "variable"] as const;
export type AmountMode = (typeof AMOUNT_MODES)[number];

export const FREQUENCIES = ["monthly", "monthly_days", "weekly", "yearly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

/** What to do when the anchor day (e.g. the 31st) doesn't exist in a month. */
export const END_OF_MONTH_POLICIES = ["clamp", "skip"] as const;
export type EndOfMonthPolicy = (typeof END_OF_MONTH_POLICIES)[number];

export const OCCURRENCE_STATUSES = ["due", "paid", "skipped"] as const;
export type OccurrenceStatus = (typeof OCCURRENCE_STATUSES)[number];

/**
 * The Google-Calendar-style question asked whenever a plan occurrence is edited
 * or deleted.
 *
 *  - `this`            → write an exception on that one occurrence only
 *  - `this_and_future` → split the series at that date, leaving the past alone
 *  - `all`             → rewrite the whole series, past included
 *  - `all_past`        → rewrite history only, leaving what's still coming alone
 */
export const EDIT_SCOPES = ["this", "this_and_future", "all", "all_past"] as const;
export type EditScope = (typeof EDIT_SCOPES)[number];

export const ROLES = ["owner", "editor", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const BUDGET_SCOPES = ["category", "area", "total"] as const;
export type BudgetScope = (typeof BUDGET_SCOPES)[number];

export const DEBT_DIRECTIONS = ["lent", "borrowed"] as const;
export type DebtDirection = (typeof DEBT_DIRECTIONS)[number];

/** Roles that are allowed to change data. Viewers can only read. */
export const WRITE_ROLES: readonly Role[] = ["owner", "editor"];

export function canWrite(role: string | null | undefined): boolean {
  return WRITE_ROLES.includes(role as Role);
}

export function isOwner(role: string | null | undefined): boolean {
  return role === "owner";
}
