"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, House, ListTodo, Menu, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { SlidingPill } from "./motion/sliding-pill";

/** Fired by the "Meer" tab; NavDrawer listens for it. */
export const OPEN_MENU_EVENT = "volt:open-menu";


const TABS = [
  { href: "/", label: "Vandaag", Icon: House },
  { href: "/agenda", label: "Agenda", Icon: CalendarDays },
  { href: "/taken", label: "Taken", Icon: ListTodo },
  { href: "/planner", label: "Planner", Icon: Wallet },
] as const;

/**
 * The menu on phones and tablets: a green pill floating above the bottom edge.
 * The current page shows as a light pill with its name; the others are icons
 * (named for screen readers). "Meer" opens the side drawer with everything
 * else (Statistieken, Zoeken, Samen, Beheer, theme, logout). From `lg` up the menu is a
 * sidebar (side-nav.tsx) in the same green.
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
      <div className="pointer-events-auto mx-auto flex h-16 max-w-md items-center justify-between gap-1 rounded-full bg-hero px-2 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.35)]">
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
                  ? "min-w-0 px-4 text-primary"
                  : "w-11 shrink-0 text-hero-muted hover:text-hero-foreground",
              )}
            >
              {current ? <SlidingPill group="bottom" className="bg-background" /> : null}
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
            // The other pages live under "Meer".
            inTabs
              ? "w-11 shrink-0 text-hero-muted hover:text-hero-foreground"
              : "px-4 text-primary",
          )}
        >
          {inTabs ? null : <SlidingPill group="bottom" className="bg-background" />}
          <Menu className="size-5 shrink-0" aria-hidden />
          {inTabs ? null : <span>Meer</span>}
        </button>
      </div>
    </nav>
  );
}
