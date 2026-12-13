"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, CalendarDays, Menu, Search, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

/** Fired by the "Meer" tab; the header's NavDrawer listens for it. */
export const OPEN_MENU_EVENT = "volt:open-menu";

const TABS = [
  { href: "/", label: "Planner", Icon: Wallet },
  { href: "/statistieken", label: "Statistieken", Icon: BarChart3 },
  { href: "/jaar", label: "Jaar", Icon: CalendarDays },
  { href: "/zoeken", label: "Zoeken", Icon: Search },
] as const;

/**
 * Tab bar along the bottom on phones and tablets: the four main pages one
 * thumb-tap away, the current one lit, and "Meer" for the rest (Samen, Beheer,
 * theme, logout) in the side drawer. From `lg` up the header holds the menu.
 *
 * It lives in the root layout, outside #app-root, so it stays put while a page
 * loads (its skeleton shows above it) and while the page rubber-bands. The
 * active tab comes from the URL, so it switches the moment a tab is tapped.
 */
export function BottomNav() {
  const pathname = usePathname();
  if (pathname === "/login") return null;

  const inTabs = TABS.some((t) => t.href === pathname);

  return (
    <nav
      aria-label="Hoofdmenu"
      className="bottom-nav fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {TABS.map(({ href, label, Icon }) => {
          const current = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  current ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                    current && "bg-primary/15",
                  )}
                >
                  <Icon className="size-5" />
                </span>
                {label}
              </Link>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event(OPEN_MENU_EVENT))}
            aria-haspopup="dialog"
            aria-controls="nav-drawer"
            className={cn(
              "flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              // Samen and Beheer live under "Meer".
              inTabs ? "text-muted-foreground hover:text-foreground" : "text-primary",
            )}
          >
            <span
              className={cn(
                "flex h-7 w-12 items-center justify-center rounded-full",
                !inTabs && "bg-primary/15",
              )}
            >
              <Menu className="size-5" />
            </span>
            Meer
          </button>
        </li>
      </ul>
    </nav>
  );
}
