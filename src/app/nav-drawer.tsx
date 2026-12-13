"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  CalendarDays,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { logout } from "./actions";
import { ThemeToggle } from "./theme-toggle";

export interface NavPage {
  key: string;
  href: string;
  label: string;
}

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  planner: Wallet,
  statistieken: BarChart3,
  jaar: CalendarDays,
  zoeken: Search,
  samen: Users,
  beheer: ShieldCheck,
};

/**
 * The page menu on narrow screens: a button that opens a drawer from the
 * left. Built on a modal <dialog>, which brings the focus trap, Escape to
 * close and an inert page behind it for free; a tap on the dimmed backdrop
 * closes it too. Hidden from `lg` up, where the header has room for the links.
 */
export function NavDrawer({ pages, active }: { pages: NavPage[]; active: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  // Keep the button's state in step however the dialog closes (Escape, a
  // backdrop tap, a link).
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const onClose = () => setOpen(false);
    dialog.addEventListener("close", onClose);
    return () => dialog.removeEventListener("close", onClose);
  }, []);

  const show = () => {
    ref.current?.showModal();
    setOpen(true);
  };
  const close = () => ref.current?.close();

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={show}
        aria-label="Menu openen"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="nav-drawer"
        className="h-10 w-10 shrink-0 border-primary/40 bg-primary/15 text-primary hover:bg-primary/25 lg:hidden [&_svg]:size-5"
      >
        <Menu />
      </Button>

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
            <form action={logout}>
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
