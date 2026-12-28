import type { Metadata } from "next";
import { Bricolage_Grotesque, Geist_Mono, Public_Sans, Sofia_Sans_Semi_Condensed } from "next/font/google";
import "./globals.css";
import Sidebar from "@/components/Sidebar";
import MobileNav from "@/components/MobileNav";
import { ToastProvider } from "@/components/Toast";
import { SettingsProvider } from "@/components/SettingsProvider";
import { ProfileProvider } from "@/components/ProfileProvider";
import { DataProvider } from "@/components/DataProvider";
import { UpAutoSync } from "@/components/UpAutoSync";
import { KeyboardShortcutsProvider } from "@/components/KeyboardShortcutsProvider";
import { DEFAULT_THEME, THEME_CLASSES } from "@/lib/themes";
import { AutoResetErrorBoundary } from "@/components/ErrorBoundary";

// Body/UI face: plain, highly legible, with true tabular figures for money columns
const publicSans = Public_Sans({
  variable: "--font-public-sans",
  subsets: ["latin"],
});

// Display face: month headings and the Ready to Assign figure only
const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  axes: ["opsz", "wdth"],
});

// Display face for the Rarity theme
const sofia = Sofia_Sans_Semi_Condensed({
  variable: "--font-sofia",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Loot Council | Personal Finance",
  description: "A locally-hosted budgeting app for tracking your finances",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Theme script to prevent flash of wrong theme
  const themeScript = `
    (function() {
      try {
        var classes = ${JSON.stringify(THEME_CLASSES)};
        var theme = localStorage.getItem('loot-council-theme');
        if (!Object.hasOwn(classes, theme)) theme = '${DEFAULT_THEME}';
        document.documentElement.classList.add(...classes[theme]);
      } catch (e) {
        document.documentElement.classList.add('theme-${DEFAULT_THEME}');
      }
    })();
  `;

  // Font variables sit on <html> because the Tailwind theme reads them at :root
  return (
    <html lang="en" className={`dark ${publicSans.variable} ${bricolage.variable} ${sofia.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="antialiased">
        <ToastProvider>
          <ProfileProvider>
            <DataProvider>
              <UpAutoSync />
              <SettingsProvider>
                <KeyboardShortcutsProvider>
                  <div className="flex min-h-screen">
                    <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-[200] focus:top-4 focus:left-4 focus:px-4 focus:py-2 focus:bg-gold focus:text-background focus:rounded-lg focus:font-medium">
                      Skip to content
                    </a>
                    <Sidebar />
                    <main id="main-content" className="flex-1 min-w-0 overflow-auto pb-20 md:pb-0">
                      <div className="mx-auto max-w-[1400px]">
                        <AutoResetErrorBoundary>
                          {children}
                        </AutoResetErrorBoundary>
                      </div>
                    </main>
                  </div>
                  <MobileNav />
                </KeyboardShortcutsProvider>
              </SettingsProvider>
            </DataProvider>
          </ProfileProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
