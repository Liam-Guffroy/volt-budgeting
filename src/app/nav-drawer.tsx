"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Cake,
  CalendarDays,
  LayoutGrid,
  Download,
  FileUp,
  House,
  UserRound,
  Landmark,
  LineChart,
  ListTodo,
  LogOut,
  Search,
  ShieldCheck,
  Tags,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PAGES, SIDE_GROUPS, type PageKey } from "@/lib/nav";
import { logout } from "./actions";
import { OPEN_MENU_EVENT } from "./bottom-nav";
import { forgetPush } from "./push-client";
import { ThemeToggle } from "./theme-toggle";

export interface NavPage {
  key: PageKey;
  href: string;
  label: string;
}

export const ICONS: Record<PageKey, React.ComponentType<{ className?: string }>> = {
  vandaag: House,
  taken: ListTodo,
  verjaardagen: Cake,
  planner: Wallet,
  statistieken: BarChart3,
  agenda: CalendarDays,
  jaar: LayoutGrid,
  zoeken: Search,
  samen: Users,
  beheer: ShieldCheck,
  beleggen: LineChart,
  vermogen: Landmark,
  categorieen: Tags,
  inlezen: FileUp,
  gegevens: Download,
  account: UserRound,
};

/**
 * The full menu on narrow screens: the green sidebar (side-nav.tsx) as a drawer
 * from the left, opened by the bottom bar's "Meer" tab. The balance and what
 * comes next on top (`peek`), then the pages, and the account, theme and logout
 * at its foot. Its colours are in globals.css (".nav-drawer").
 *
 * Built on a modal <dialog>, which brings the focus trap, Escape to close and
 * an inert page behind it for free; a tap on the dimmed backdrop closes it too.
 * In the root layout, so it opens while a page is still loading.
 */
export function NavDrawer({
  name,
  inHousehold,
  isAdmin,
  peek,
}: {
  name: string;
  inHousehold: boolean;
  isAdmin: boolean;
  peek: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pathname = usePathname();

  // Opened by the "Meer" tab in the bottom bar (bottom-nav.tsx).
  useEffect(() => {
    const open = () => ref.current?.showModal();
    window.addEventListener(OPEN_MENU_EVENT, open);
    return () => window.removeEventListener(OPEN_MENU_EVENT, open);
  }, []);

  const close = () => ref.current?.close();

  if (pathname === "/login") return null;

  const groups = SIDE_GROUPS.map((keys) => keys.filter((k) => k !== "samen" || inHousehold || pathname === "/samen"));
  if (isAdmin) groups[groups.length - 1].push("beheer");

  return (
    <dialog
      ref={ref}
      id="nav-drawer"
      aria-label="Menu"
      // The dialog itself only receives clicks on its backdrop: everything
      // inside sits in the panel below.
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="nav-drawer fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-72 max-w-[85vw] border-0 bg-hero p-0 text-foreground shadow-xl backdrop:bg-black/50 lg:hidden"
    >
      <div className="flex h-full flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
        <div className="flex items-center justify-between py-2 pl-6 pr-3">
          <span className="font-display text-[1.375rem] font-bold tracking-tight text-primary">Volt</span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={close}
            aria-label="Menu sluiten"
            className="size-11 [&_svg]:size-5"
          >
            <X />
          </Button>
        </div>

        <div className="sidenav-peek px-6 pb-3 empty:hidden">{peek}</div>

        <nav aria-label="Pagina's" className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-2">
          {groups.map((keys) => (
            <ul key={keys[0]}>
              {keys.map((key) => {
                const page = PAGES.find((p) => p.key === key)!;
                const Icon = ICONS[key];
                return (
                  <li key={key}>
                    <Link
                      href={page.href}
                      onClick={close}
                      aria-current={pathname === page.href ? "page" : undefined}
                      className="nav-drawer-row"
                    >
                      <Icon aria-hidden className="size-[18px] shrink-0" />
                      {page.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ))}
        </nav>

        <div className="nav-drawer-foot flex items-center p-3">
          <Link
            href="/account"
            onClick={close}
            aria-current={pathname === "/account" ? "page" : undefined}
            aria-label={`Account van ${name}`}
            className="nav-drawer-row min-w-0 flex-1"
          >
            <span
              aria-hidden
              className="-mx-[5px] grid size-7 shrink-0 place-content-center rounded-full bg-muted text-[13px] font-semibold text-primary"
            >
              {name.trim().charAt(0).toUpperCase() || "?"}
            </span>
            <span className="truncate">{name}</span>
          </Link>
          <ThemeToggle withLabel />
          <form action={logout} onSubmit={() => void forgetPush()}>
            <button type="submit" aria-label="Uitloggen" className="nav-drawer-row">
              <LogOut aria-hidden className="size-[18px] shrink-0" />
            </button>
          </form>
        </div>
      </div>
    </dialog>
  );
}
