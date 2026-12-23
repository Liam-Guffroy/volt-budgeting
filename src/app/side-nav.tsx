"use client";

import { useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { PAGES, SIDE_GROUPS, type PageKey } from "@/lib/nav";
import { logout } from "./actions";
import { ICONS } from "./nav-drawer";
import { forgetPush } from "./push-client";
import { ThemeToggle } from "./theme-toggle";

/**
 * The menu from `lg` up: a green bar down the left with the balance on top
 * (`peek`, side-peek.tsx), the pages as tabs of which the current one runs into
 * the page, and the account, theme and logout at its foot. Where the window is
 * too narrow for names it's a strip of icons that opens under the mouse or the
 * Tab key. How it looks is in globals.css (".sidenav"), which also makes room
 * beside the page.
 *
 * In the root layout, so it stays put while a page loads.
 */
export function SideNav({ name, inHousehold, peek }: { name: string; inHousehold: boolean; peek: React.ReactNode }) {
  const pathname = usePathname();
  const pill = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLElement>(null);

  // One tab behind the current page, that slides to the next one.
  useLayoutEffect(() => {
    const el = pill.current;
    const nav = list.current;
    if (!el || !nav) return;
    const place = () => {
      const at = nav.querySelector<HTMLElement>("[aria-current]");
      el.style.opacity = at ? "1" : "0";
      if (!at) return;
      el.style.height = `${at.offsetHeight}px`;
      el.style.transform = `translateY(${at.offsetTop}px)`;
      if (nav.dataset.ready === undefined) {
        // The first time it's just there; from then on it slides.
        void el.offsetHeight;
        nav.dataset.ready = "";
      }
    };
    place();
    // Another window size can lay the pages out differently.
    const watch = new ResizeObserver(place);
    watch.observe(nav);
    return () => watch.disconnect();
  }, [pathname, inHousehold]);

  if (pathname === "/login") return null;

  const link = (key: PageKey) => {
    const page = PAGES.find((p) => p.key === key)!;
    const Icon = ICONS[key];
    return (
      <li key={key}>
        <Link href={page.href} aria-current={pathname === page.href ? "page" : undefined} className="sidenav-row">
          <Icon aria-hidden className="size-[18px] shrink-0" />
          <span>{page.label}</span>
        </Link>
      </li>
    );
  };

  return (
    <aside className="sidenav">
      <p className="sidenav-brand" aria-hidden>
        <span>V</span>
        <span>olt</span>
      </p>
      <div className="sidenav-peek">{peek}</div>
      <nav ref={list} aria-label="Pagina's">
        <span ref={pill} aria-hidden className="sidenav-pill" />
        {SIDE_GROUPS.map((keys) => (
          <ul key={keys[0]}>{keys.filter((k) => k !== "samen" || inHousehold || pathname === "/samen").map(link)}</ul>
        ))}
      </nav>
      <div className="sidenav-foot">
        <Link
          href="/account"
          aria-current={pathname === "/account" ? "page" : undefined}
          aria-label={`Account van ${name}`}
          className="sidenav-row"
        >
          <span aria-hidden className="sidenav-face">
            {name.trim().charAt(0).toUpperCase() || "?"}
          </span>
          <span className="truncate">{name}</span>
        </Link>
        <ThemeToggle withLabel />
        <form action={logout} onSubmit={() => void forgetPush()}>
          <button type="submit">
            <LogOut aria-hidden className="size-[18px] shrink-0" />
            <span>Uitloggen</span>
          </button>
        </form>
      </div>
    </aside>
  );
}
