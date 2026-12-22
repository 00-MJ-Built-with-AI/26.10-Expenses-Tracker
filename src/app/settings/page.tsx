import Link from "next/link";
import {
  ChartPie, ChevronLeft, CreditCard, HandCoins, History, Layers, Route, Tag, Users, Zap, type LucideIcon,
} from "lucide-react";

import { DefaultAreaControl, LanguageSwitcher, MonthStartControl } from "@/components/settings/settings-controls";
import { SignOutButton } from "@/components/settings/sign-out-button";
import { DailyBackup } from "@/components/settings/daily-backup";
import { BackupPanel } from "@/components/settings/backup-panel";
import { PasswordPanel } from "@/components/settings/password-panel";
import { getDictionary } from "@/lib/i18n";
import { getContext, getLocale } from "@/lib/workspace";
import { db } from "@/lib/db";
import { cloudFolders, getBackupStatus } from "@/lib/auto-backup";
import { formatSaved } from "@/lib/backup-name";

export default async function SettingsPage() {
  const [locale, context] = await Promise.all([getLocale(), getContext()]);
  const { workspace } = context;
  const t = getDictionary(locale);
  const backup = getBackupStatus(workspace.id);

  const currentUser = await db.user.findUnique({
    where: { id: context.userId },
    select: { email: true, passwordHash: true },
  });

  const [areaList, categories, accounts, templates, people, members] = await Promise.all([
    db.area.findMany({
      where: { workspaceId: workspace.id, archived: false },
      orderBy: { name: "asc" },
      select: { id: true, name: true, nameAr: true },
    }),
    db.category.count({ where: { workspaceId: workspace.id, archived: false } }),
    db.account.count({ where: { workspaceId: workspace.id, archived: false } }),
    db.template.count({ where: { workspaceId: workspace.id } }),
    db.person.count({ where: { workspaceId: workspace.id, archived: false } }),
    db.membership.count({ where: { workspaceId: workspace.id } }),
  ]);

  const links: Array<{ href: string; label: string; hint: string; count?: number; icon: LucideIcon }> = [
    { href: "/settings/areas", label: t.areas.title, hint: t.areas.subtitle, count: areaList.length, icon: Layers },
    { href: "/settings/categories", label: t.categories.title, hint: t.categories.subtitle, count: categories, icon: Tag },
    { href: "/accounts", label: t.accounts.title, hint: t.accounts.subtitle, count: accounts, icon: CreditCard },
    { href: "/settings/templates", label: t.templates.title, hint: t.templates.subtitle, count: templates, icon: Zap },
    { href: "/debts", label: t.debts.title, hint: t.debts.subtitle, count: people, icon: HandCoins },
    { href: "/settings/members", label: t.members.title, hint: t.members.subtitle, count: members, icon: Users },
    { href: "/overview", label: t.overview.title, hint: t.overview.subtitle, icon: Route },
    { href: "/reports", label: t.reports.title, hint: t.reports.forecastBody, icon: ChartPie },
    { href: "/history", label: t.history.title, hint: t.history.subtitle, icon: History },
  ];

  return (
    <main className="flex flex-col gap-4 pb-6">
      <h1 className="text-xl font-semibold">{t.settings.title}</h1>

      <div className="grid gap-2 md:grid-cols-2 2xl:grid-cols-4">
        {links.map(({ href, label, hint, count, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="card flex items-center gap-3 px-3 py-3 transition hover:border-accent/40 active:bg-surface2"
          >
            <Icon className="size-5 shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{label}</span>
              <span className="block truncate text-xs text-muted">{hint}</span>
            </span>
            {count !== undefined && <span className="tnum text-sm text-muted">{count}</span>}
            <ChevronLeft className="size-4 shrink-0 rotate-180 text-muted flip-rtl" />
          </Link>
        ))}
      </div>

      <div className="grid items-start gap-4 md:grid-cols-2 2xl:grid-cols-3">
        <div className="flex flex-col gap-4">
          <DefaultAreaControl areas={areaList} value={workspace.defaultAreaId} />
          <MonthStartControl value={workspace.monthStartDay} />
        </div>
        <div className="flex flex-col gap-4">
          <LanguageSwitcher />
          <div className="card flex justify-between p-3 text-sm">
            <span className="text-muted">{t.settings.baseCurrency}</span>
            <span className="font-medium">{workspace.currency}</span>
          </div>
          <PasswordPanel hasPassword={!!currentUser?.passwordHash} />
          <SignOutButton email={currentUser?.email ?? ""} />
        </div>
        <BackupPanel isOwner={context.role === "owner"}>
          {/* Someone else's server has no folder of yours to put it in. */}
          {context.role === "owner" && !process.env.VERCEL && (
            <DailyBackup
              folder={workspace.backupFolder}
              suggestions={workspace.backupFolder ? [] : await cloudFolders()}
              lastSaved={backup.at ? formatSaved(backup.at, locale) : null}
              problem={workspace.backupFolder ? backup.error : null}
            />
          )}
        </BackupPanel>
      </div>
    </main>
  );
}
