import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Inter, Cairo } from "next/font/google";
import "./globals.css";

import { BottomNav } from "@/components/shell/bottom-nav";
import { BackKey } from "@/components/shell/back";
import { SideNav } from "@/components/shell/side-nav";
import { UndoBar } from "@/components/history/undo-bar";
import { QuickAddProvider } from "@/components/quick-add/quick-add-provider";
import { I18nProvider } from "@/lib/i18n/provider";
import { dir, getDictionary } from "@/lib/i18n";
import { getDebtsDueCount, getDueNowCount, getPickerData } from "@/lib/queries";
import { getContextOrNull, getLocale } from "@/lib/workspace";
import { db } from "@/lib/db";
import { getBackupStatus } from "@/lib/auto-backup";
import { formatSaved } from "@/lib/backup-name";
import { clampNavWidth, NAV_ORDER_COOKIE, NAV_WIDTH_COOKIE, parseNavOrder } from "@/lib/nav";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

// Cairo reads well at small sizes and has the Latin glyphs too, so mixed
// Arabic/Latin lines (amounts next to labels) stay visually consistent.
const cairo = Cairo({
  variable: "--font-arabic",
  subsets: ["arabic", "latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Masareef",
  description: "Track expenses, recurring bills and installments.",
  applicationName: "Masareef",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Masareef",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0f1117",
  width: "device-width",
  initialScale: 1,
  // Pinch-zoom is deliberately NOT locked: blocking it is an accessibility
  // failure for anyone who needs to magnify. Inputs use a 16px base size, which
  // is what actually stops iOS auto-zooming on focus.
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [locale, context] = await Promise.all([getLocale(), getContextOrNull()]);
  const t = getDictionary(locale);

  const store = await cookies();
  const navWidth = clampNavWidth(store.get(NAV_WIDTH_COOKIE)?.value);

  const shell = (children: React.ReactNode) => (
    // The browser updates --nav-w while the menu is being dragged, ahead of the
    // cookie the server reads, so the two may briefly differ on hydration.
    <html
      lang={locale}
      dir={dir(locale)}
      data-theme="dark"
      style={{ "--nav-w": `${navWidth}px` } as React.CSSProperties}
      suppressHydrationWarning
    >
      <body className={`${inter.variable} ${cairo.variable} antialiased`}>{children}</body>
    </html>
  );

  // Signed out: the login and register pages share this layout, so render a
  // bare shell rather than trying to load a workspace that doesn't exist yet.
  if (!context) {
    return shell(
      <I18nProvider locale={locale} currency="JOD">
        <div className="mx-auto min-h-screen w-full max-w-sm px-4 pt-4">{children}</div>
      </I18nProvider>,
    );
  }

  const { workspace, userId } = context;
  const [pickerData, dueNow, debtsDue, latest] = await Promise.all([
    getPickerData(workspace.id),
    getDueNowCount(workspace.id),
    getDebtsDueCount(workspace.id),
    // Your own newest change only — someone else's edit isn't yours to undo.
    db.changeSet.findFirst({
      where: { workspaceId: workspace.id, userId },
      orderBy: { createdAt: "desc" },
      select: { id: true, verb: true, title: true },
    }),
  ]);

  const sideNavLabels = {
    appName: t.app.name,
    home: t.nav.home,
    overview: t.overview.title,
    transactions: t.nav.transactions,
    plans: t.nav.plans,
    reports: t.reports.title,
    debts: t.debts.title,
    accounts: t.accounts.title,
    history: t.history.title,
    settings: t.settings.title,
    add: t.common.add,
    resize: t.settings.resizeMenu,
    saveBackup: t.settings.saveBackup,
    undoLast: t.settings.undoLast,
    reorder: t.settings.reorderHint,
  };

  // Said where it's seen every day: a backup that quietly stopped is the kind
  // of thing you find out about on the day you need it.
  const backup = workspace.backupFolder ? getBackupStatus(workspace.id) : null;
  const backupNote = backup?.error
    ? { text: t.backup.navFailed, bad: true }
    : backup?.at
      ? { text: formatSaved(backup.at, locale), bad: false }
      : null;

  return shell(
    <I18nProvider locale={locale} currency={workspace.currency}>
      <QuickAddProvider data={pickerData}>
        {/*
          Phone: bottom bar. Desktop: a resizable sidebar, with the content
          inset by its width. `ps-` is a logical property, so the inset flips
          sides in Arabic automatically. The content uses the whole window —
          each screen decides how many columns that is worth.
        */}
        <SideNav
          labels={sideNavLabels}
          dueCount={dueNow}
          debtCount={debtsDue}
          lastChangeId={latest?.id ?? null}
          initialOrder={parseNavOrder(store.get(NAV_ORDER_COOKIE)?.value)}
          initialWidth={navWidth}
          backupNote={backupNote}
        />

        <div className="lg:ps-[var(--nav-w)]">
          <div className="mx-auto min-h-screen w-full max-w-lg px-4 pt-4 md:max-w-3xl lg:max-w-[120rem] lg:px-6 lg:pt-6">
            {children}
          </div>
        </div>

        <UndoBar latest={latest} />
        <Suspense fallback={null}>
          <BackKey />
        </Suspense>
        <BottomNav labels={t.nav} dueCount={dueNow} />
      </QuickAddProvider>
    </I18nProvider>,
  );
}
