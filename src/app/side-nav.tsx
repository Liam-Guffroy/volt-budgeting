"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { FOLD_COOKIE, PAGES, SIDE_GROUPS, type PageKey } from "@/lib/nav";
import { logout } from "./actions";
import { ICONS } from "./nav-drawer";
import { forgetPush } from "./push-client";
import { ThemeToggle } from "./theme-toggle";

/** From here on names fit beside a full-width page; the same as in globals.css. */
const NAMES_FIT = "(min-width: 1280px)";

/**
 * The menu from `lg` up: a green bar down the left with the balance on top
 * (`peek`, side-peek.tsx), the pages as tabs of which the current one runs into
 * the page, and the account, theme and logout at its foot. The button at the
 * top, or Ctrl+B, folds it to its icons: no names or amounts in view, and it
 * stays that way. Pointing at an icon then names it. Where the window is too
 * narrow for names it's always that strip, which opens under the mouse or the
 * Tab key. How it looks is in globals.css (".sidenav"), which also makes room
 * beside the page.
 *
 * In the root layout, so it stays put while a page loads.
 */
export function SideNav({
  startFolded,
  name,
  inHousehold,
  peek,
}: {
  startFolded: boolean;
  name: string;
  inHousehold: boolean;
  peek: React.ReactNode;
}) {
  const [folded, setFolded] = useState(startFolded);
  const [tip, setTip] = useState<{ text: string; top: number } | null>(null);
  const pathname = usePathname();
  const pill = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLElement>(null);

  const fold = useCallback((next: boolean) => {
    setFolded(next);
    setTip(null);
    document.cookie = `${FOLD_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "b") return;
      if (!window.matchMedia(NAMES_FIT).matches) return;
      e.preventDefault();
      fold(!folded);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [fold, folded]);

  /** Folded: the name of the icon under the mouse or the focus, beside it. */
  function point(e: React.SyntheticEvent) {
    const at = (e.target as Element).closest<HTMLElement>("a, button");
    if (!folded || !at || !window.matchMedia(NAMES_FIT).matches) return setTip(null);
    const { top, height } = at.getBoundingClientRect();
    setTip({ text: at.getAttribute("aria-label") ?? at.textContent ?? "", top: top + height / 2 });
  }

  // One tab behind the current page, that slides to the next one.
  useLayoutEffect(() => {
    const el = pill.current;
    const nav = list.current;
    if (!el || !nav) return;
    const place = (slide: boolean) => {
      el.style.transition = slide ? "" : "none";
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
    place(true);
    // Another window size, or folding, can lay the pages out differently: then
    // it moves along at once. The first call comes by itself and changes nothing.
    let first = true;
    const watch = new ResizeObserver(() => {
      if (!first) place(false);
      first = false;
    });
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
    <>
      <aside
        className="sidenav"
        data-folded={folded || undefined}
        onPointerOver={point}
        onPointerLeave={() => setTip(null)}
        onFocus={(e) => {
          if (e.target.matches(":focus-visible")) point(e);
        }}
        onBlur={() => setTip(null)}
      >
        <div className="sidenav-top">
          <p className="sidenav-brand" aria-hidden>
            <span>V</span>
            <span>olt</span>
          </p>
          <button
            type="button"
            onClick={() => fold(!folded)}
            aria-expanded={!folded}
            aria-label={folded ? "Menu uitklappen" : "Menu inklappen"}
            aria-keyshortcuts="Control+B"
            className="sidenav-fold"
          >
            {folded ? <PanelLeftOpen aria-hidden className="size-[18px]" /> : <PanelLeftClose aria-hidden className="size-[18px]" />}
          </button>
        </div>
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
      {tip ? (
        <span aria-hidden className="sidenav-tip" style={{ top: tip.top }}>
          {tip.text}
        </span>
      ) : null}
    </>
  );
}
