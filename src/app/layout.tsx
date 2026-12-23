import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import { cookies } from "next/headers";
import { NAV_COOKIE, navLook, toNavLook } from "@/lib/nav";
import { THEME_COLORS } from "@/lib/theme";
import { getAccount } from "@/lib/session";
import { BottomNav } from "./bottom-nav";
import { OfflineSync } from "./offline-queue";
import { RubberBand } from "./rubber-band";
import { SideNav } from "./side-nav";
import { SideBudgets } from "./side-budgets";
import { SideMonth } from "./side-month";
import { SidePeek } from "./side-peek";
import { ServiceWorker } from "./service-worker";
import { Toaster } from "./toaster";
import "./globals.css";

// Inter for text, Bricolage Grotesque for headings and the big numbers
// (globals.css maps them to font-sans and font-display). Self-hosted by Next.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-bricolage",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Volt — budgetplanner",
  description: "Wat houd ik over, en hoeveel moet ik reserveren?",
  applicationName: "Volt",
  // iOS: open full-screen from the home screen, under the name "Volt". The
  // manifest (manifest.ts) and the touch icon (apple-icon.png) are linked by
  // Next from their file names.
  appleWebApp: { capable: true, title: "Volt", statusBarStyle: "default" },
};

// viewport-fit=cover reports the phone's notch and home-bar insets, which
// the sticky header and the bottom bar pad themselves with.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Runs before first paint so the saved theme is applied with no light-mode
// flash. Falls back to the OS preference when the user hasn't chosen yet. Also
// points the theme-color meta tag (rendered just above it) at the dark
// background, so the phone's status bar matches the page.
const themeScript = `(function(){try{var t=localStorage.getItem('theme');var dark=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(dark){document.documentElement.classList.add('dark');var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content','${THEME_COLORS.dark}');}}catch(e){}})();`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const account = await getAccount();
  const look = toNavLook((await cookies()).get(NAV_COOKIE)?.value);
  const { peek } = navLook(look);
  return (
    <html
      lang="nl-BE"
      className={`${inter.variable} ${bricolage.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* The script below may re-point this before hydration. */}
        <meta name="theme-color" content={THEME_COLORS.light} suppressHydrationWarning />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="font-sans antialiased">
        {/* RubberBand moves this wrapper when a page is dragged past its edge. */}
        <div id="app-root">{children}</div>
        {account ? (
          <SideNav
            key={account.id}
            initial={look}
            name={account.name}
            inHousehold={account.inHousehold}
            peek={
              peek && peek !== "snel" ? (
                <Suspense>
                  {peek === "saldo" ? (
                    <SidePeek userId={account.id} />
                  ) : peek === "maand" ? (
                    <SideMonth userId={account.id} />
                  ) : (
                    <SideBudgets userId={account.id} />
                  )}
                </Suspense>
              ) : null
            }
          />
        ) : null}
        <BottomNav />
        <RubberBand />
        <Toaster />
        <OfflineSync account={account?.id ?? null} />
        <ServiceWorker />
      </body>
    </html>
  );
}
