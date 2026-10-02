"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, UserPlus, X } from "lucide-react";

import { Sheet } from "@/components/ui/sheet";
import { changeMemberRole, createInvite, removeMember, revokeInvite } from "@/app/actions/auth";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/cn";
import type { Role } from "@/lib/enums";

export type MemberRow = {
  userId: string;
  name: string | null;
  email: string;
  role: string;
  isYou: boolean;
};

export type InviteRow = {
  id: string;
  role: string;
  token: string;
  expiresAt: string;
};

export function MemberManager({
  members,
  invites,
  isOwner,
}: {
  members: MemberRow[];
  invites: InviteRow[];
  isOwner: boolean;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [inviting, setInviting] = useState(false);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const roleLabel = (role: string) =>
    role === "owner" ? t.members.owner : role === "editor" ? t.members.editor : t.members.viewer;

  const invite = (role: Role) => {
    startTransition(async () => {
      const result = await createInvite(role);
      if (result.ok) {
        setNewToken(result.data.token);
        setCopied(false);
        router.refresh();
      }
    });
  };

  const linkFor = (token: string) =>
    typeof window === "undefined" ? "" : `${window.location.origin}/invite/${token}`;

  const copy = async (token: string) => {
    await navigator.clipboard?.writeText(linkFor(token));
    setCopied(true);
  };

  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="card divide-y divide-line/60 p-1">
          {members.map((member) => (
            <div key={member.userId} className="flex items-center gap-3 px-3 py-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-medium text-accent">
                {(member.name ?? member.email).charAt(0).toUpperCase()}
              </span>

              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {member.name ?? member.email}
                  {member.isYou && <span className="ms-1 text-xs text-muted">({t.members.you})</span>}
                </span>
                <span className="block truncate text-xs text-muted">{member.email}</span>
              </span>

              {isOwner && !member.isYou ? (
                <select
                  value={member.role}
                  disabled={pending}
                  onChange={(event) =>
                    startTransition(async () => {
                      await changeMemberRole(member.userId, event.target.value);
                      router.refresh();
                    })
                  }
                  className="rounded-lg border border-line bg-surface2 px-2 py-1 text-xs"
                >
                  <option value="editor">{t.members.editor}</option>
                  <option value="viewer">{t.members.viewer}</option>
                  <option value="owner">{t.members.owner}</option>
                </select>
              ) : (
                <span className="shrink-0 text-xs text-muted">{roleLabel(member.role)}</span>
              )}

              {isOwner && !member.isYou && (
                <button
                  type="button"
                  aria-label={t.members.remove}
                  onClick={() =>
                    startTransition(async () => {
                      await removeMember(member.userId);
                      router.refresh();
                    })
                  }
                  className="rounded-lg p-1.5 text-expense transition active:bg-surface2"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        {invites.length > 0 && (
          <div className="card divide-y divide-line/60 p-1">
            {invites.map((row) => (
              <div key={row.id} className="flex items-center gap-3 px-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-muted">
                    {t.members.pending} · {roleLabel(row.role)}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => copy(row.token)}
                  className="rounded-lg p-1.5 text-muted transition active:bg-surface2"
                  aria-label={t.members.copyLink}
                >
                  <Copy className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={t.common.delete}
                  onClick={() =>
                    startTransition(async () => {
                      await revokeInvite(row.id);
                      router.refresh();
                    })
                  }
                  className="rounded-lg p-1.5 text-expense transition active:bg-surface2"
                >
                  <X className="size-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {isOwner && (
          <button type="button" onClick={() => setInviting(true)} className="btn-primary">
            <UserPlus className="size-4" />
            {t.members.invite}
          </button>
        )}
      </div>

      <Sheet
        open={inviting}
        onClose={() => {
          setInviting(false);
          setNewToken(null);
        }}
        title={t.members.invite}
      >
        <div className="flex flex-col gap-3 p-4">
          {newToken ? (
            <>
              <p className="text-sm font-medium">{t.members.inviteSent}</p>
              <p className="text-xs text-muted">{t.members.inviteHint}</p>
              <div className="break-all rounded-xl bg-surface2 px-3 py-2 text-xs" dir="ltr">
                {linkFor(newToken)}
              </div>
              <button type="button" onClick={() => copy(newToken)} className="btn-primary">
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                {copied ? t.members.copied : t.members.copyLink}
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">{t.members.role}</p>
              {(["editor", "viewer"] as Role[]).map((role) => (
                <button
                  key={role}
                  type="button"
                  disabled={pending}
                  onClick={() => invite(role)}
                  className={cn(
                    "flex flex-col items-start rounded-xl border border-line bg-surface2 p-3 text-start",
                    "transition active:scale-[0.99]",
                  )}
                >
                  <span className="font-medium">
                    {role === "editor" ? t.members.editor : t.members.viewer}
                  </span>
                  <span className="text-xs text-muted">
                    {role === "editor" ? t.members.editorHint : t.members.viewerHint}
                  </span>
                </button>
              ))}
            </>
          )}
        </div>
      </Sheet>
    </>
  );
}
