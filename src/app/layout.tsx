import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Inter } from "next/font/google";
import { cookies } from "next/headers";
import { FOLD_COOKIE } from "@/lib/nav";
import { THEME_COLORS } from "@/lib/theme";
import { getAccount } from "@/lib/session";
import { BottomNav } from "./bottom-nav";
import { NavDrawer } from "./nav-drawer";
import { OfflineSync } from "./offline-queue";
import { RubberBand } from "./rubber-band";
import { SideNav } from "./side-nav";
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
  const folded = (await cookies()).get(FOLD_COOKIE)?.value === "1";
  // On top of both menus; read once (side-peek.tsx).
  const peek = account ? (
    <Suspense
      fallback={
        <>
          <div className="h-5 w-24 rounded bg-white/10" />
          <div className="mt-1 h-8 w-32 rounded bg-white/10" />
          <div className="mt-3 h-[4.5rem] rounded bg-white/10" />
        </>
      }
    >
      <SidePeek userId={account.id} />
    </Suspense>
  ) : null;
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
            startFolded={folded}
            name={account.name}
            inHousehold={account.inHousehold}
            peek={peek}
          />
        ) : null}
        {account ? (
          <NavDrawer
            key={`drawer-${account.id}`}
            name={account.name}
            inHousehold={account.inHousehold}
            isAdmin={account.isAdmin}
            peek={peek}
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
