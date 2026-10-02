"use server";

import { AuthError } from "next-auth";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import bcrypt from "bcryptjs";

import { db } from "@/lib/db";
import { signIn, signOut } from "@/lib/auth";
import { getContext, requireOwner } from "@/lib/workspace";
import { ROLES, type Role } from "@/lib/enums";
import type { ActionResult } from "./transactions";

const credentials = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8),
});

/**
 * `signIn` throws a redirect on success, which must be allowed to propagate —
 * catching everything here would swallow it and leave the user on the form.
 */
export async function signInWithPassword(raw: unknown): Promise<ActionResult> {
  const parsed = credentials.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalidCredentials" };

  try {
    await signIn("credentials", {
      email: parsed.data.email.toLowerCase(),
      password: parsed.data.password,
      redirectTo: "/",
    });
  } catch (error) {
    if (error instanceof AuthError) return { ok: false, error: "invalidCredentials" };
    throw error;
  }

  return { ok: true, data: undefined };
}

export async function registerWithPassword(raw: unknown): Promise<ActionResult> {
  const parsed = credentials
    .extend({ name: z.string().trim().max(80).optional() })
    .safeParse(raw);
  if (!parsed.success) {
    const tooShort = parsed.error.issues.some((issue) => issue.path[0] === "password");
    return { ok: false, error: tooShort ? "passwordTooShort" : "invalidCredentials" };
  }

  const email = parsed.data.email.toLowerCase();
  const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) return { ok: false, error: "emailTaken" };

  await db.user.create({
    data: {
      email,
      name: parsed.data.name || null,
      passwordHash: await bcrypt.hash(parsed.data.password, 10),
    },
  });

  try {
    await signIn("credentials", { email, password: parsed.data.password, redirectTo: "/" });
  } catch (error) {
    if (error instanceof AuthError) return { ok: false, error: "invalidCredentials" };
    throw error;
  }

  return { ok: true, data: undefined };
}

/**
 * Change (or, for a Google-only account, first set) the sign-in password.
 *
 * The current password is required whenever one exists — otherwise anyone who
 * found an unlocked session could lock the real owner out.
 */
export async function changePassword(raw: unknown): Promise<ActionResult> {
  const parsed = z
    .object({
      currentPassword: z.string().optional(),
      newPassword: z.string().min(8),
    })
    .safeParse(raw);
  if (!parsed.success) return { ok: false, error: "passwordTooShort" };

  const { userId } = await getContext();
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });

  if (user.passwordHash) {
    const valid = await bcrypt.compare(parsed.data.currentPassword ?? "", user.passwordHash);
    if (!valid) return { ok: false, error: "wrongPassword" };
  }

  await db.user.update({
    where: { id: userId },
    data: { passwordHash: await bcrypt.hash(parsed.data.newPassword, 10) },
  });

  return { ok: true, data: undefined };
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/login" });
}

// ─────────────────────────────────────────────────────────────
// Sharing
// ─────────────────────────────────────────────────────────────

/**
 * Creates a single-use invitation and returns the link. The link is shown to
 * the owner to pass on however they like — no email service to configure, and
 * no address for the app to leak.
 */
export async function createInvite(role: string): Promise<ActionResult<{ token: string }>> {
  const parsedRole = z.enum(ROLES).safeParse(role);
  if (!parsedRole.success || parsedRole.data === "owner") {
    return { ok: false, error: "Pick editor or viewer." };
  }

  const { workspace, userId } = await requireOwner();
  const token = randomBytes(24).toString("base64url");

  await db.invite.create({
    data: {
      workspaceId: workspace.id,
      email: "",
      role: parsedRole.data,
      token,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      createdById: userId,
    },
  });

  revalidatePath("/", "layout");
  return { ok: true, data: { token } };
}

export async function acceptInvite(token: string): Promise<ActionResult<{ workspaceId: string }>> {
  const { userId } = await getContext();

  const invite = await db.invite.findUnique({ where: { token } });
  if (!invite || invite.acceptedAt) return { ok: false, error: "This invitation is no longer valid." };
  if (invite.expiresAt < new Date()) return { ok: false, error: "This invitation has expired." };

  const already = await db.membership.findUnique({
    where: { workspaceId_userId: { workspaceId: invite.workspaceId, userId } },
  });

  if (!already) {
    await db.membership.create({
      data: { workspaceId: invite.workspaceId, userId, role: invite.role },
    });
  }

  await db.invite.update({ where: { id: invite.id }, data: { acceptedAt: new Date() } });

  revalidatePath("/", "layout");
  return { ok: true, data: { workspaceId: invite.workspaceId } };
}

export async function changeMemberRole(userId: string, role: string): Promise<ActionResult> {
  const parsedRole = z.enum(ROLES).safeParse(role);
  if (!parsedRole.success) return { ok: false, error: "Unknown role." };

  const context = await requireOwner();
  if (userId === context.userId) return { ok: false, error: "You can't change your own access." };

  await db.membership.updateMany({
    where: { workspaceId: context.workspace.id, userId },
    data: { role: parsedRole.data as Role },
  });

  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function removeMember(userId: string): Promise<ActionResult> {
  const context = await requireOwner();
  if (userId === context.userId) return { ok: false, error: "You can't remove yourself." };

  await db.membership.deleteMany({ where: { workspaceId: context.workspace.id, userId } });

  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function revokeInvite(id: string): Promise<ActionResult> {
  const context = await requireOwner();
  await db.invite.deleteMany({ where: { id, workspaceId: context.workspace.id } });

  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}
