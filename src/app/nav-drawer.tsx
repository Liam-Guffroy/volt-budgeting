"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import {
  BarChart3,
  CalendarDays,
  CalendarRange,
  Download,
  FileUp,
  UserRound,
  Landmark,
  LineChart,
  LogOut,
  Search,
  ShieldCheck,
  Tags,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { logout } from "./actions";
import type { PageKey } from "./app-header";
import { OPEN_MENU_EVENT } from "./bottom-nav";
import { forgetPush } from "./push-client";
import { ThemeToggle } from "./theme-toggle";

export interface NavPage {
  key: PageKey;
  href: string;
  label: string;
}

const ICONS: Record<PageKey, React.ComponentType<{ className?: string }>> = {
  planner: Wallet,
  statistieken: BarChart3,
  agenda: CalendarDays,
  jaar: CalendarRange,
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
 * The full menu on narrow screens, as a drawer from the left, opened by the
 * bottom bar's "Meer" tab. Built on a modal <dialog>, which brings the focus trap, Escape to
 * close and an inert page behind it for free; a tap on the dimmed backdrop
 * closes it too. Hidden from `lg` up, where the header has room for the links.
 */
export function NavDrawer({ pages, active }: { pages: NavPage[]; active: string }) {
  const ref = useRef<HTMLDialogElement>(null);

  // Opened by the "Meer" tab in the bottom bar (bottom-nav.tsx).
  useEffect(() => {
    const open = () => ref.current?.showModal();
    window.addEventListener(OPEN_MENU_EVENT, open);
    return () => window.removeEventListener(OPEN_MENU_EVENT, open);
  }, []);

  const close = () => ref.current?.close();

  return (
    <>
      <dialog
        ref={ref}
        id="nav-drawer"
        aria-label="Menu"
        // The dialog itself only receives clicks on its backdrop: everything
        // inside sits in the panel below.
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        className="nav-drawer fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-72 max-w-[85vw] border-0 border-r border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/50 lg:hidden"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-border py-3 pl-5 pr-3">
            <span className="text-lg font-semibold tracking-tight text-primary">Volt</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={close}
              aria-label="Menu sluiten"
              className="[&_svg]:size-5"
            >
              <X />
            </Button>
          </div>

          <nav aria-label="Pagina's" className="flex-1 overflow-y-auto p-3">
            <ul className="space-y-1">
              {pages.map((page) => {
                const Icon = ICONS[page.key];
                const current = page.key === active;
                return (
                  <li key={page.key}>
                    <Link
                      href={page.href}
                      onClick={close}
                      aria-current={current ? "page" : undefined}
                      className={cn(
                        "flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        current ? "bg-muted text-primary" : "hover:bg-muted",
                      )}
                    >
                      {Icon ? (
                        <Icon
                          className={cn(
                            "size-[18px] shrink-0",
                            current ? "text-primary" : "text-muted-foreground",
                          )}
                        />
                      ) : null}
                      {page.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="space-y-1 border-t border-border p-3">
            <ThemeToggle withLabel />
            <form action={logout} onSubmit={() => void forgetPush()}>
              <button
                type="submit"
                className="flex h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <LogOut className="size-[18px] shrink-0 text-muted-foreground" />
                Uitloggen
              </button>
            </form>
          </div>
        </div>
      </dialog>
    </>
  );
}
