import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { getAccount } from "@/lib/session";
import type { Where } from "@/lib/where";
import { cn } from "@/lib/utils";
import { NavDrawer } from "./nav-drawer";
import { AccountMenu } from "./account-menu";
import { CommandMenu } from "./command-menu";
import { SlidingPill } from "./motion/sliding-pill";

const PAGES = [
  { key: "planner", href: "/", label: "Planner" },
  { key: "statistieken", href: "/statistieken", label: "Statistieken" },
  { key: "agenda", href: "/agenda", label: "Agenda" },
  { key: "jaar", href: "/jaar", label: "Jaar" },
  { key: "zoeken", href: "/zoeken", label: "Zoeken" },
  { key: "samen", href: "/samen", label: "Samen" },
  // Less used: in the account menu (desktop) and the drawer (phones), not
  // in the page tabs.
  { key: "beleggen", href: "/beleggen", label: "Beleggen", menu: true },
  { key: "vermogen", href: "/vermogen", label: "Vermogen", menu: true },
  { key: "categorieen", href: "/categorieen", label: "Categorieën", menu: true },
  { key: "inlezen", href: "/inlezen", label: "Bank inlezen", menu: true },
  { key: "gegevens", href: "/gegevens", label: "Gegevens", menu: true },
  { key: "account", href: "/account", label: "Account", menu: true },
  // A card on the account page; on a phone the drawer goes straight to it.
  { key: "beheer", href: "/account#beheer", label: "Beheer", menu: true },
] as const;

const inMenu = (p: (typeof PAGES)[number]) => "menu" in p && p.menu;

export type PageKey = (typeof PAGES)[number]["key"];

/**
 * Title, page navigation, theme toggle and logout — shared by every page.
 * "Samen" only appears for accounts that share a household with someone, and
 * "Beheer" only for admins (the account page checks that itself as well). Below `lg`
 * the main pages are in the bottom bar (bottom-nav.tsx) and the rest in a side
 * drawer (NavDrawer). The line under the title names the page and, given
 * `where`, the month or year being viewed.
 */
export async function AppHeader({ active, where }: { active: PageKey; where?: Where }) {
  const pageLabel = PAGES.find((p) => p.key === active)?.label ?? "";
  const account = await getAccount();
  const inHousehold = account?.inHousehold === true;
  const pages = PAGES.filter((p) =>
    p.key === "samen"
      ? inHousehold || active === "samen"
      : p.key === "beheer"
        ? account?.isAdmin === true
        : true,
  );

  return (
    // Below lg it sticks to the top of the screen (full width, over a blurred
    // page), so where you are stays in view while scrolling.
    <header className="sticky top-0 z-30 -mx-4 -mt-8 mb-5 flex items-center gap-3 bg-background/85 px-4 pb-3 pt-[max(0.9rem,env(safe-area-inset-top))] backdrop-blur-md lg:static lg:mx-0 lg:mt-0 lg:mb-8 lg:gap-4 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
      {/* Phones and tablets: opened by the bottom bar's "Meer" tab. */}
      <NavDrawer
        pages={pages.map(({ key, href, label }) => ({ key, href, label }))}
        active={active}
      />

      <CommandMenu pages={pages.map(({ key, href, label }) => ({ key, href, label }))} />

      {/* Small line: the app; big line: the page. The month or year is in the
          picker just below. */}
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-primary">Volt</p>
        <h1 className="truncate font-display text-2xl font-bold tracking-tight lg:text-3xl">
          {pageLabel}
        </h1>
      </div>

      {where?.resetHref ? (
        <Link
          href={where.resetHref}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0")}
        >
          {where.resetLabel ?? "Naar nu"}
        </Link>
      ) : null}

      {/* Desktop: the pages as one segmented control (the current one raised),
          then the account menu with theme and logout. */}
      <div className="hidden shrink-0 items-center gap-3 lg:flex">
        <nav
          aria-label="Pagina's"
          className="flex items-center gap-0.5 rounded-full bg-card p-1 dark:border dark:border-border"
        >
          {pages.filter((p) => !inMenu(p)).map((page) => {
            const current = page.key === active;
            return (
              <Link
                key={page.key}
                href={page.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "press relative isolate rounded-full px-4 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  current
                    ? "text-nav-active"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {current ? <SlidingPill group="header" className="bg-nav" /> : null}
                {page.label}
              </Link>
            );
          })}
        </nav>
        {account ? (
          <AccountMenu
            name={account.name}
            links={pages.filter((p) => inMenu(p) && p.key !== "beheer").map(({ key, href, label }) => ({ key, href, label }))}
            active={active}
          />
        ) : null}
      </div>
    </header>
  );
}
