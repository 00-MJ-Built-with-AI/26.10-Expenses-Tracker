import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { db } from "./db";
import { auth } from "./auth";
import { canWrite, isOwner, type Role } from "./enums";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, type Locale } from "./i18n";

export type WorkspaceContext = {
  workspace: Awaited<ReturnType<typeof db.workspace.findFirstOrThrow>>;
  role: Role;
  userId: string;
};

/**
 * The signed-in user's workspace and role, or null when nobody is signed in.
 *
 * Returns null rather than redirecting so the root layout can render the login
 * and register pages — they share the same layout as everything else.
 */
export async function getContextOrNull(): Promise<WorkspaceContext | null> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  const membership = await db.membership.findFirst({
    where: { userId },
    include: { workspace: true },
    orderBy: { createdAt: "asc" },
  });

  if (membership) {
    return { workspace: membership.workspace, role: membership.role as Role, userId };
  }

  return claimOrCreateWorkspace(userId);
}

/**
 * First sign-in. If a workspace already exists with nobody attached to it —
 * which is exactly the state left by using the app before logins were added —
 * the first user to sign in adopts it as owner, so no data is stranded.
 * Otherwise they get a fresh workspace of their own.
 */
async function claimOrCreateWorkspace(userId: string): Promise<WorkspaceContext> {
  const orphan = await db.workspace.findFirst({
    where: { members: { none: {} } },
    orderBy: { createdAt: "asc" },
  });

  if (orphan) {
    await db.membership.create({
      data: { workspaceId: orphan.id, userId, role: "owner" },
    });
    return { workspace: orphan, role: "owner", userId };
  }

  const created = await db.workspace.create({
    data: {
      name: "My Money",
      currency: "JOD",
      locale: DEFAULT_LOCALE,
      monthStartDay: 1,
      members: { create: { userId, role: "owner" } },
    },
  });

  return { workspace: created, role: "owner", userId };
}

/** Same, but sends the user to the login page instead of returning null. */
export async function getContext(): Promise<WorkspaceContext> {
  const context = await getContextOrNull();
  if (!context) redirect("/login");
  return context;
}

export async function getWorkspace() {
  const { workspace } = await getContext();
  return workspace;
}

/**
 * Guard for every action that changes data. Viewers can read everything and
 * write nothing, and the check lives on the server where it can't be skipped.
 */
export async function requireWrite(): Promise<WorkspaceContext> {
  const context = await getContext();
  if (!canWrite(context.role)) {
    throw new Error("Your access is read-only.");
  }
  return context;
}

export async function requireOwner(): Promise<WorkspaceContext> {
  const context = await getContext();
  if (!isOwner(context.role)) {
    throw new Error("Only the workspace owner can do that.");
  }
  return context;
}

/** The cookie wins over the workspace default, so the choice is per-device. */
export async function getLocale(): Promise<Locale> {
  const store = await cookies();
  const fromCookie = store.get(LOCALE_COOKIE)?.value;
  if (isLocale(fromCookie)) return fromCookie;

  const context = await getContextOrNull();
  return isLocale(context?.workspace.locale) ? (context.workspace.locale as Locale) : DEFAULT_LOCALE;
}

export type Workspace = Awaited<ReturnType<typeof getWorkspace>>;
