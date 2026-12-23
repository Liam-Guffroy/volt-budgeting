"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { NAV_COOKIE, NAV_LOOKS, navLook, nextLook, PAGES, SIDE_GROUPS, type NavLook } from "@/lib/nav";
import { logout } from "./actions";
import { ICONS } from "./nav-drawer";
import { forgetPush } from "./push-client";
import { SideAdd } from "./side-add";
import { ThemeToggle } from "./theme-toggle";

const EVENT = "volt:nav-look";

/** Show the menu another way, from any client code. */
export const setNavLook = (look: NavLook) => window.dispatchEvent(new CustomEvent<NavLook>(EVENT, { detail: look }));

/**
 * The menu as a sidebar, from `lg` up, in one of the looks of lib/nav.ts; with
 * "boven" the header keeps the menu and nothing shows here. Alt+M goes to the
 * next look, Alt+Shift+M back. How each looks is in globals.css (".sidenav"),
 * which also makes room beside the page and hides the header's own menu. Where
 * the window is too narrow for names it's a strip of icons that opens under
 * the mouse or the Tab key.
 *
 * In the root layout, so it stays put while a page loads. `peek` holds the
 * figures of the look the server last knew of (`initial`), for the looks
 * that have any.
 */
export function SideNav({
  initial,
  name,
  inHousehold,
  peek,
}: {
  initial: NavLook;
  name: string;
  inHousehold: boolean;
  peek: React.ReactNode;
}) {
  const [look, setLook] = useState(initial);
  const [told, setTold] = useState<NavLook | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const pill = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLElement>(null);
  const now = useRef(look);

  useEffect(() => {
    let timer: number | undefined;
    const show = (next: NavLook) => {
      now.current = next;
      document.cookie = `${NAV_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
      setLook(next);
      setTold(next);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setTold(null), 2500);
      // Its figures are only read when they're shown.
      const { peek } = navLook(next);
      if (peek && peek !== "snel") router.refresh();
    };
    const onLook = (e: Event) => show((e as CustomEvent<NavLook>).detail);
    const onKey = (e: KeyboardEvent) => {
      // The key itself: on a Mac Alt+M types a "µ".
      if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== "KeyM" && e.key.toLowerCase() !== "m") return;
      if (!window.matchMedia("(min-width: 1024px)").matches) return;
      e.preventDefault();
      show(nextLook(now.current, e.shiftKey ? -1 : 1));
    };
    window.addEventListener(EVENT, onLook);
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(EVENT, onLook);
      document.removeEventListener("keydown", onKey);
    };
  }, [router]);

  // One pill behind the current page, that slides to the next one.
  useLayoutEffect(() => {
    const el = pill.current;
    const nav = list.current;
    if (!el || !nav) return;
    const place = () => {
      const at = nav.querySelector<HTMLElement>("[aria-current]");
      el.style.opacity = at ? "1" : "0";
      if (!at) return;
      el.style.height = `${at.offsetHeight}px`;
      el.style.transform = `translate(${at.offsetLeft}px, ${at.offsetTop}px)`;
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
  }, [pathname, look, inHousehold]);

  if (pathname === "/login") return null;

  const { skin, peek: shows } = navLook(look);
  const extra = shows ? (
    <div className="sidenav-peek">{shows === "snel" ? <SideAdd /> : navLook(initial).peek === shows ? peek : null}</div>
  ) : null;
  const onTop = shows === "saldo" || shows === "snel";

  const link = (key: string) => {
    const page = PAGES.find((p) => p.key === key)!;
    const Icon = ICONS[page.key];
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
      {skin === null ? null : (
        // A new one per look: switching by keyboard shouldn't animate.
        <aside key={look} className="sidenav" data-look={skin} data-peek={shows ?? undefined}>
          <p className="sidenav-brand" aria-hidden>
            <span>V</span>
            <span>olt</span>
          </p>
          {onTop ? extra : null}
          <nav ref={list} aria-label="Pagina's">
            <span ref={pill} aria-hidden className="sidenav-pill" />
            {SIDE_GROUPS.map((keys) => (
              <ul key={keys[0]}>{keys.filter((k) => k !== "samen" || inHousehold || pathname === "/samen").map(link)}</ul>
            ))}
          </nav>
          {onTop ? null : extra}
          <div className="sidenav-foot">
            <Link href="/account" aria-current={pathname === "/account" ? "page" : undefined} className="sidenav-row" aria-label={`Account van ${name}`}>
              <span aria-hidden className="sidenav-face">
                {name.trim().charAt(0).toUpperCase() || "?"}
              </span>
              <span className="truncate">{name}</span>
            </Link>
            <ThemeToggle withLabel />
            <form action={logout} onSubmit={() => void forgetPush()}>
              <button type="submit" className="sidenav-row">
                <LogOut aria-hidden className="size-[18px] shrink-0" />
                <span>Uitloggen</span>
              </button>
            </form>
          </div>
        </aside>
      )}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 hidden justify-center lg:flex">
        {told ? (
          <p className="rounded-full bg-foreground px-5 py-3 text-sm font-medium text-background shadow-lg">
            Menu {NAV_LOOKS.findIndex((l) => l.key === told) + 1} van {NAV_LOOKS.length}: {navLook(told).label}
          </p>
        ) : null}
      </div>
    </>
  );
}
