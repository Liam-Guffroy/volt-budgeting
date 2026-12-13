import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { householdOf } from "@/lib/household";
import { getAccount } from "@/lib/session";
import type { Where } from "@/lib/where";
import { cn } from "@/lib/utils";
import { NavDrawer } from "./nav-drawer";
import { AccountMenu } from "./account-menu";

const PAGES = [
  { key: "planner", href: "/", label: "Planner" },
  { key: "statistieken", href: "/statistieken", label: "Statistieken" },
  { key: "jaar", href: "/jaar", label: "Jaar" },
  { key: "zoeken", href: "/zoeken", label: "Zoeken" },
  { key: "samen", href: "/samen", label: "Samen" },
  { key: "beheer", href: "/beheer", label: "Beheer" },
] as const;

type PageKey = (typeof PAGES)[number]["key"];

/**
 * Title, page navigation, theme toggle and logout — shared by every page.
 * "Samen" only appears for accounts that share a household with someone, and
 * "Beheer" only for admins (the page checks that itself as well). Below `lg`
 * the main pages are in the bottom bar (bottom-nav.tsx) and the rest in a side
 * drawer (NavDrawer). The line under the title names the page and, given
 * `where`, the month or year being viewed.
 */
export async function AppHeader({ active, where }: { active: PageKey; where?: Where }) {
  const pageLabel = PAGES.find((p) => p.key === active)?.label ?? "";
  const account = await getAccount();
  const inHousehold = account !== null && (await householdOf(account.id)) !== null;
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
    <header className="sticky top-0 z-30 -mx-4 -mt-8 mb-6 flex items-center gap-3 border-b border-border bg-background/90 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur lg:static lg:mx-0 lg:mt-0 lg:mb-8 lg:gap-4 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
      {/* Phones and tablets: opened by the bottom bar's "Meer" tab. */}
      <NavDrawer
        pages={pages.map(({ key, href, label }) => ({ key, href, label }))}
        active={active}
      />

      <div className="min-w-0 flex-1">
        <h1 className="text-xl font-semibold tracking-tight text-primary lg:text-2xl">Volt</h1>
        <p className="truncate text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{pageLabel}</span>
          {where ? ` · ${where.label}` : null}
        </p>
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
          className="flex items-center gap-0.5 rounded-xl border border-border bg-muted/60 p-1"
        >
          {pages.map((page) => {
            const current = page.key === active;
            return (
              <Link
                key={page.key}
                href={page.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  current
                    ? "bg-card text-primary shadow-sm ring-1 ring-primary/40 dark:bg-primary/15"
                    : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
                )}
              >
                {page.label}
              </Link>
            );
          })}
        </nav>
        {account ? <AccountMenu name={account.name} /> : null}
      </div>
    </header>
  );
}
