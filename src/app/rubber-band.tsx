"use client";

import { useEffect, useRef } from "react";
import { ArrowDown } from "lucide-react";

/**
 * Rubber-band overscroll: drag past the top or bottom of a page and it follows
 * your finger with growing resistance, then springs back when you let go.
 *
 * iPhones already do this natively, so there this does nothing. On other touch
 * devices (Android) the browser's own edge effect is switched off (the
 * `rubber-band` class on <html> sets overscroll-behavior: none) and replaced
 * by this one. Mouse and trackpad scrolling are left alone, and so is anyone
 * who asked their system for reduced motion.
 *
 * Switching the browser's effect off also switches off its pull-to-refresh,
 * so this brings its own: pull down at the top past REFRESH_AT and an arrow
 * above the page flips to "Loslaten om te vernieuwen"; letting go reloads.
 *
 * It moves #app-root with a transform only while a drag is past the edge; the
 * rest of the time the element has no transform at all.
 */

// How far (in px the page has moved, after resistance) a pull must go to reload.
const REFRESH_AT = 90;
// Where the page waits while the reload starts.
const HOLD_AT = 64;

// How far the content moves for a given finger distance: starts 1:1-ish and
// flattens out, never exceeding the viewport height (iOS uses the same curve).
function resist(distance: number, size: number): number {
  return (1 - 1 / ((distance * 0.55) / size + 1)) * size;
}

export function RubberBand() {
  const indicator = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const ios =
      /iP(hone|ad|od)/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const root = document.getElementById("app-root");
    const ind = indicator.current;
    if (ios || !touch || reduced || !root || !ind) return;

    const html = document.documentElement;
    html.classList.add("rubber-band");

    let tracking = false;
    let decided = false; // whether this drag is vertical (checked once)
    let startX = 0;
    let startY = 0;
    let anchor: number | null = null; // finger y when the edge was reached
    let dir = 0; // 1 = pulling down at the top, -1 = pulling up at the bottom
    let offset = 0;
    let springTimer = 0;
    let armed = false; // far enough down to reload on release
    let reloading = false;

    // The arrow sits in the gap the pulled-down page leaves at the top.
    const showIndicator = (px: number) => {
      if (px <= 0) {
        ind.style.opacity = "0";
        ind.style.transform = "translate3d(-50%, -100%, 0)";
        return;
      }
      ind.style.opacity = String(Math.min(1, px / REFRESH_AT));
      ind.style.transform = `translate3d(-50%, ${Math.max(px - 48, -48)}px, 0)`;
      const nowArmed = px >= REFRESH_AT;
      if (nowArmed !== armed) {
        armed = nowArmed;
        ind.dataset.armed = armed ? "true" : "false";
        if (label.current) {
          label.current.textContent = armed ? "Loslaten om te vernieuwen" : "Trek om te vernieuwen";
        }
      }
    };

    const atTop = () => window.scrollY <= 0;
    const atBottom = () =>
      window.scrollY + window.innerHeight >= html.scrollHeight - 1;

    const apply = (px: number) => {
      offset = px;
      root.style.transform = px === 0 ? "" : `translate3d(0, ${px}px, 0)`;
      showIndicator(dir === 1 ? px : 0);
    };

    const onStart = (e: TouchEvent) => {
      // One finger, and not inside an open dialog (the menu drawer).
      tracking =
        !reloading && e.touches.length === 1 && !document.querySelector("dialog[open]");
      if (!tracking) return;
      window.clearTimeout(springTimer);
      decided = false;
      anchor = null;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      root.style.transition = "none";
      ind.style.transition = "none";
    };

    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const { clientX: x, clientY: y } = e.touches[0];

      // Sideways drags (a wide table, the chart scrubber) are not ours.
      if (!decided) {
        if (Math.abs(x - startX) < 4 && Math.abs(y - startY) < 4) return;
        decided = true;
        if (Math.abs(x - startX) > Math.abs(y - startY)) {
          tracking = false;
          return;
        }
      }

      if (anchor === null) {
        // Measure from the last position before this move, so the move that
        // crosses the edge already counts.
        if (atTop() && y > startY) {
          anchor = startY;
          dir = 1;
        } else if (atBottom() && y < startY) {
          anchor = startY;
          dir = -1;
        } else {
          // Still scrolling normally; measure from here once the edge is hit.
          startY = y;
          return;
        }
      }

      const distance = (y - anchor) * dir;
      if (distance <= 0) {
        // Dragged back past where the edge was reached: normal scrolling again.
        apply(0);
        anchor = null;
        startY = y;
        return;
      }
      apply(resist(distance, window.innerHeight) * dir);
    };

    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      if (offset === 0) {
        root.style.transition = "";
        return;
      }
      const spring = "450ms cubic-bezier(0.2, 0.8, 0.2, 1)";
      root.style.transition = `transform ${spring}`;
      ind.style.transition = `transform ${spring}, opacity ${spring}`;

      if (dir === 1 && armed) {
        // Settle at HOLD_AT with a spinning arrow, then reload.
        reloading = true;
        ind.dataset.loading = "true";
        if (label.current) label.current.textContent = "Vernieuwen…";
        root.style.transform = `translate3d(0, ${HOLD_AT}px, 0)`;
        ind.style.opacity = "1";
        ind.style.transform = `translate3d(-50%, ${HOLD_AT - 48}px, 0)`;
        window.setTimeout(() => window.location.reload(), 250);
        return;
      }
      apply(0);
      // A timer rather than transitionend, which doesn't always fire.
      springTimer = window.setTimeout(() => {
        if (!tracking) root.style.transition = "";
      }, 500);
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    window.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      window.clearTimeout(springTimer);
      html.classList.remove("rubber-band");
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
      root.style.transform = "";
      root.style.transition = "";
    };
  }, []);

  return (
    <div
      ref={indicator}
      aria-hidden
      data-armed="false"
      className="ptr-indicator pointer-events-none fixed left-1/2 top-[max(0.5rem,env(safe-area-inset-top))] z-40 flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground whitespace-nowrap opacity-0 shadow-md"
      style={{ transform: "translate3d(-50%, -100%, 0)" }}
    >
      <ArrowDown className="ptr-arrow size-4 transition-transform duration-200" />
      <span ref={label}>Trek om te vernieuwen</span>
    </div>
  );
}
