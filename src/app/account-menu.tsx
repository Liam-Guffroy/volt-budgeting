"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Download, FileUp, Landmark, LineChart, LogOut, Tags, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { logout } from "./actions";
import { forgetPush } from "./push-client";
import { ThemeToggle } from "./theme-toggle";

/**
 * Desktop: a round button with the account's initial that opens a small menu
 * with the name, the theme switch and logout — so the page tabs next to it are
 * only pages. Phones get the same items in the side drawer.
 */
const LINK_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  beleggen: LineChart,
  vermogen: Landmark,
  categorieen: Tags,
  inlezen: FileUp,
  gegevens: Download,
  account: UserRound,
};

export function AccountMenu({
  name,
  links = [],
  active,
}: {
  name: string;
  /** Less used pages (Categorieën, Gegevens), listed above the theme switch. */
  links?: { key: string; href: string; label: string }[];
  active?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Close on a click outside or on Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const initial = name.trim().charAt(0).toUpperCase() || "?";

  return (
    <div ref={wrapper} className="relative">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Account van ${name}`}
        className={cn(
          "flex size-11 items-center justify-center press rounded-full bg-card text-sm font-semibold text-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border dark:border-border",
          open && "bg-muted",
        )}
      >
        {initial}
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-full z-40 mt-2 w-60 rounded-3xl border border-border bg-card p-2 shadow-xl"
        >
          <div className="flex items-center gap-3 px-3 py-2">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary">
              {initial}
            </span>
            <span className="truncate text-sm font-medium">{name}</span>
          </div>
          <div className="my-1 border-t border-border" />
          {links.map((l) => {
            const Icon = LINK_ICONS[l.key];
            return (
              <Link
                key={l.key}
                href={l.href}
                role="menuitem"
                onClick={() => setOpen(false)}
                aria-current={l.key === active ? "page" : undefined}
                className={cn(
                  "flex h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  l.key === active && "text-primary",
                )}
              >
                {Icon ? <Icon className="size-[18px] shrink-0 text-muted-foreground" /> : null}
                {l.label}
              </Link>
            );
          })}
          {links.length > 0 ? <div className="my-1 border-t border-border" /> : null}
          <ThemeToggle withLabel />
          <form action={logout} onSubmit={() => void forgetPush()}>
            <button
              type="submit"
              role="menuitem"
              className="flex h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <LogOut className="size-[18px] shrink-0 text-muted-foreground" />
              Uitloggen
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
