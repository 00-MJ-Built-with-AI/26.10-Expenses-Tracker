import type { Metadata, Viewport } from "next";
import { Inter, Cairo } from "next/font/google";
import "./globals.css";

import { BottomNav } from "@/components/shell/bottom-nav";
import { SideNav } from "@/components/shell/side-nav";
import { QuickAddProvider } from "@/components/quick-add/quick-add-provider";
import { I18nProvider } from "@/lib/i18n/provider";
import { dir, getDictionary } from "@/lib/i18n";
import { getDueNowCount, getPickerData } from "@/lib/queries";
import { getContextOrNull, getLocale } from "@/lib/workspace";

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

  const shell = (children: React.ReactNode) => (
    <html lang={locale} dir={dir(locale)} data-theme="dark">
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

  const { workspace } = context;
  const [pickerData, dueNow] = await Promise.all([
    getPickerData(workspace.id),
    getDueNowCount(workspace.id),
  ]);

  const sideNavLabels = {
    appName: t.app.name,
    home: t.nav.home,
    transactions: t.nav.transactions,
    plans: t.nav.plans,
    reports: t.reports.title,
    debts: t.debts.title,
    settings: t.settings.title,
    add: t.common.add,
  };

  return shell(
    <I18nProvider locale={locale} currency={workspace.currency}>
      <QuickAddProvider data={pickerData}>
        {/*
          Phone: bottom bar. Desktop: a fixed sidebar, with the content inset by
          its width. `ps-60` is a logical property, so the inset flips sides in
          Arabic automatically.
        */}
        <SideNav labels={sideNavLabels} dueCount={dueNow} />

        <div className="lg:ps-60">
          <div className="mx-auto min-h-screen w-full max-w-lg px-4 pt-4 md:max-w-2xl lg:max-w-6xl lg:px-8 lg:pt-8">
            {children}
          </div>
        </div>

        <BottomNav labels={t.nav} dueCount={dueNow} />
      </QuickAddProvider>
    </I18nProvider>,
  );
}
