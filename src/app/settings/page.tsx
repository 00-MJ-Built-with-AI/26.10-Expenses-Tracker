import Link from "next/link";
import { ChartPie, ChevronLeft, CreditCard, HandCoins, Layers, Tag, Users, Zap } from "lucide-react";

import { LanguageSwitcher, MonthStartControl } from "@/components/settings/settings-controls";
import { SignOutButton } from "@/components/settings/sign-out-button";
import { BackupPanel } from "@/components/settings/backup-panel";
import { PasswordPanel } from "@/components/settings/password-panel";
import { getDictionary } from "@/lib/i18n";
import { getContext, getLocale } from "@/lib/workspace";
import { db } from "@/lib/db";

export default async function SettingsPage() {
  const [locale, context] = await Promise.all([getLocale(), getContext()]);
  const { workspace } = context;
  const t = getDictionary(locale);

  const currentUser = await db.user.findUnique({
    where: { id: context.userId },
    select: { email: true, passwordHash: true },
  });

  const [areas, categories, accounts, templates, people, members] = await Promise.all([
    db.area.count({ where: { workspaceId: workspace.id, archived: false } }),
    db.category.count({ where: { workspaceId: workspace.id, archived: false } }),
    db.account.count({ where: { workspaceId: workspace.id, archived: false } }),
    db.template.count({ where: { workspaceId: workspace.id } }),
    db.person.count({ where: { workspaceId: workspace.id, archived: false } }),
    db.membership.count({ where: { workspaceId: workspace.id } }),
  ]);

  const links = [
    { href: "/settings/areas", label: t.areas.title, hint: t.areas.subtitle, count: areas, icon: Layers },
    { href: "/settings/categories", label: t.categories.title, hint: t.categories.subtitle, count: categories, icon: Tag },
    { href: "/settings/accounts", label: t.accounts.title, hint: t.accounts.subtitle, count: accounts, icon: CreditCard },
    { href: "/settings/templates", label: t.templates.title, hint: t.templates.subtitle, count: templates, icon: Zap },
    { href: "/debts", label: t.debts.title, hint: t.debts.subtitle, count: people, icon: HandCoins },
    { href: "/settings/members", label: t.members.title, hint: t.members.subtitle, count: members, icon: Users },
  ];

  const reportsLink = {
    href: "/reports",
    label: t.reports.title,
    hint: t.reports.forecastBody,
    icon: ChartPie,
  };

  return (
    <main className="flex flex-col gap-4 pb-6 lg:max-w-4xl">
      <h1 className="text-xl font-semibold">{t.settings.title}</h1>

      <Link
        href={reportsLink.href}
        className="card flex items-center gap-3 px-3 py-3 transition active:bg-surface2"
      >
        <reportsLink.icon className="size-5 shrink-0 text-accent" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{reportsLink.label}</span>
          <span className="block text-xs text-muted">{reportsLink.hint}</span>
        </span>
        <ChevronLeft className="size-4 rotate-180 text-muted flip-rtl" />
      </Link>

      <div className="card divide-y divide-line/60 p-1">
        {links.map(({ href, label, hint, count, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="flex items-center gap-3 rounded-xl px-3 py-3 transition active:bg-surface2"
          >
            <Icon className="size-5 shrink-0 text-muted" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{label}</span>
              <span className="block text-xs text-muted">{hint}</span>
            </span>
            <span className="tnum text-sm text-muted">{count}</span>
            <ChevronLeft className="size-4 rotate-180 text-muted flip-rtl" />
          </Link>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <LanguageSwitcher />
        <MonthStartControl value={workspace.monthStartDay} />
      </div>

      <div className="card p-3 text-sm">
        <div className="flex justify-between">
          <span className="text-muted">{t.settings.baseCurrency}</span>
          <span className="font-medium">{workspace.currency}</span>
        </div>
      </div>

      <BackupPanel isOwner={context.role === "owner"} />

      <PasswordPanel hasPassword={!!currentUser?.passwordHash} />

      <SignOutButton email={currentUser?.email ?? ""} />
    </main>
  );
}
