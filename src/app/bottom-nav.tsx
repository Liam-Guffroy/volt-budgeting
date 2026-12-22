"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, CalendarDays, Menu, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { SlidingPill } from "./motion/sliding-pill";

/** Fired by the "Meer" tab; the header's NavDrawer listens for it. */
export const OPEN_MENU_EVENT = "volt:open-menu";


const TABS = [
  { href: "/", label: "Planner", Icon: Wallet },
  { href: "/statistieken", label: "Statistieken", Icon: BarChart3 },
  { href: "/agenda", label: "Agenda", Icon: CalendarDays },
] as const;

/**
 * The menu on phones and tablets: a dark pill floating above the bottom edge.
 * The current page shows as a light pill with its name; the others are icons
 * (named for screen readers). "Meer" opens the side drawer with everything
 * else (Zoeken, Samen, Beheer, theme, logout). From `lg` up the header holds
 * the menu.
 *
 * It lives in the root layout, outside #app-root, so it stays put while a page
 * loads and while the page rubber-bands. The active tab comes from the URL.
 */
export function BottomNav() {
  const pathname = usePathname();
  if (pathname === "/login") return null;

  const inTabs = TABS.some((t) => t.href === pathname);

  return (
    <nav
      data-bottom-nav
      aria-label="Hoofdmenu"
      className="bottom-nav pointer-events-none fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] lg:hidden"
    >
      <div className="pointer-events-auto mx-auto flex h-16 max-w-md items-center justify-between gap-1 rounded-full bg-nav px-2 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.35)]">
        {TABS.map(({ href, label, Icon }) => {
          const current = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={current ? "page" : undefined}
              aria-label={current ? undefined : label}
              className={cn(
                "relative isolate flex h-12 items-center justify-center gap-2 press rounded-full text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint",
                current
                  ? "px-4 text-nav-active-foreground"
                  : "w-12 text-nav-foreground hover:text-nav-active",
              )}
            >
              {current ? <SlidingPill group="bottom" className="bg-nav-active" /> : null}
              <Icon className="size-5 shrink-0" aria-hidden />
              {current ? <span className="truncate">{label}</span> : null}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event(OPEN_MENU_EVENT))}
          aria-haspopup="dialog"
          aria-controls="nav-drawer"
          aria-label="Meer"
          className={cn(
            "relative isolate flex h-12 items-center justify-center gap-2 press rounded-full text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint",
            // Zoeken, Samen and Beheer live under "Meer".
            inTabs
              ? "w-12 text-nav-foreground hover:text-nav-active"
              : "px-4 text-nav-active-foreground",
          )}
        >
          {inTabs ? null : <SlidingPill group="bottom" className="bg-nav-active" />}
          <Menu className="size-5 shrink-0" aria-hidden />
          {inTabs ? null : <span>Meer</span>}
        </button>
      </div>
    </nav>
  );
}
