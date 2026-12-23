import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { PAGES, type PageKey } from "@/lib/nav";
import { getAccount } from "@/lib/session";
import type { Where } from "@/lib/where";
import { cn } from "@/lib/utils";
import { NavDrawer } from "./nav-drawer";
import { CommandMenu } from "./command-menu";

/**
 * The page's title, and the phone's menu and Ctrl+K — shared by every page.
 * "Samen" only appears for accounts that share a household with someone, and
 * "Beheer" only for admins (the account page checks that itself as well). Below `lg`
 * the main pages are in the bottom bar (bottom-nav.tsx) and the rest in a side
 * drawer (NavDrawer); from `lg` up the menu is a sidebar (side-nav.tsx). The line under the title names the page and, given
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
        <p className="text-[13px] font-semibold text-primary lg:hidden">Volt</p>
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
    </header>
  );
}
