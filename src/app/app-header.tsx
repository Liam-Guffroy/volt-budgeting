import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { householdOf } from "@/lib/household";
import { getAccount } from "@/lib/session";
import type { Where } from "@/lib/where";
import { cn } from "@/lib/utils";
import { logout } from "./actions";
import { NavDrawer } from "./nav-drawer";
import { ThemeToggle } from "./theme-toggle";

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

      <div className="hidden shrink-0 items-center gap-1 lg:flex">
        <nav aria-label="Pagina's" className="mr-1 flex flex-wrap items-center gap-1">
          {pages.map((page) => (
            <Link
              key={page.key}
              href={page.href}
              aria-current={page.key === active ? "page" : undefined}
              className={cn(
                buttonVariants({
                  variant: page.key === active ? "outline" : "ghost",
                  size: "sm",
                }),
              )}
            >
              {page.label}
            </Link>
          ))}
        </nav>
        <ThemeToggle />
        <form action={logout}>
          <Button type="submit" variant="ghost" size="sm">
            Uitloggen
          </Button>
        </form>
      </div>
    </header>
  );
}
