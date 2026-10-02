import { MemberManager } from "@/components/settings/member-manager";
import { SettingsHeader } from "@/components/settings/settings-header";
import { db } from "@/lib/db";
import { getDictionary } from "@/lib/i18n";
import { getContext, getLocale } from "@/lib/workspace";

export default async function MembersPage() {
  const [locale, context] = await Promise.all([getLocale(), getContext()]);
  const t = getDictionary(locale);

  const [memberships, invites] = await Promise.all([
    db.membership.findMany({
      where: { workspaceId: context.workspace.id },
      orderBy: { createdAt: "asc" },
      include: { user: { select: { id: true, name: true, email: true } } },
    }),
    db.invite.findMany({
      where: { workspaceId: context.workspace.id, acceptedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, role: true, token: true, expiresAt: true },
    }),
  ]);

  return (
    <main className="flex flex-col gap-4 pb-6 lg:max-w-3xl">
      <SettingsHeader title={t.members.title} subtitle={t.members.subtitle} />
      <MemberManager
        isOwner={context.role === "owner"}
        members={memberships.map((membership) => ({
          userId: membership.user.id,
          name: membership.user.name,
          email: membership.user.email,
          role: membership.role,
          isYou: membership.user.id === context.userId,
        }))}
        invites={invites.map((invite) => ({
          ...invite,
          expiresAt: invite.expiresAt.toISOString(),
        }))}
      />
    </main>
  );
}
