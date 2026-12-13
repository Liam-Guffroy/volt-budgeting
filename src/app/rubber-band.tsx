"use client";

import { useEffect } from "react";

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
 * It moves #app-root with a transform only while a drag is past the edge; the
 * rest of the time the element has no transform at all.
 */

// How far the content moves for a given finger distance: starts 1:1-ish and
// flattens out, never exceeding the viewport height (iOS uses the same curve).
function resist(distance: number, size: number): number {
  return (1 - 1 / ((distance * 0.55) / size + 1)) * size;
}

export function RubberBand() {
  useEffect(() => {
    const ios =
      /iP(hone|ad|od)/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const root = document.getElementById("app-root");
    if (ios || !touch || reduced || !root) return;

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

    const atTop = () => window.scrollY <= 0;
    const atBottom = () =>
      window.scrollY + window.innerHeight >= html.scrollHeight - 1;

    const apply = (px: number) => {
      offset = px;
      root.style.transform = px === 0 ? "" : `translate3d(0, ${px}px, 0)`;
    };

    const onStart = (e: TouchEvent) => {
      // One finger, and not inside an open dialog (the menu drawer).
      tracking = e.touches.length === 1 && !document.querySelector("dialog[open]");
      if (!tracking) return;
      window.clearTimeout(springTimer);
      decided = false;
      anchor = null;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      root.style.transition = "none";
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
      root.style.transition = "transform 450ms cubic-bezier(0.2, 0.8, 0.2, 1)";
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

  return null;
}
