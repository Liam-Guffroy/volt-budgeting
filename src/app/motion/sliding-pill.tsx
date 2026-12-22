"use client";

import { useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { calm, EASE_MOVE } from "./calm";

/** Where each menu's pill was last seen. Kept outside React: every page renders
    its own header, so the pill on the next page is a new element. */
const lastSeen = new Map<string, { left: number; width: number; top: number }>();

/**
 * The background of a menu's current item. On the next page it starts from
 * where it was and slides to its new place, so one pill moves instead of two
 * swapping. Put it inside the current link (`relative isolate`).
 */
export function SlidingPill({ group, className }: { group: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    // Already sliding (development runs effects twice): measuring now would
    // give a place halfway.
    if (!el || el.getAnimations().length > 0) return;
    const measure = () => {
      const { left, width, top } = el.getBoundingClientRect();
      return { left, width, top };
    };
    const now = measure();
    if (now.width === 0) return; // this menu is hidden at this screen size
    const from = lastSeen.get(group);
    lastSeen.set(group, now);
    // Another height means the window or the page changed shape: don't fly.
    if (from && from.left !== now.left && Math.abs(from.top - now.top) < 40 && !calm()) {
      el.animate(
        [
          { transform: `translateX(${from.left - now.left}px)`, width: `${from.width}px` },
          { transform: "none", width: `${now.width}px` },
        ],
        { duration: 260, easing: EASE_MOVE },
      );
    }
    const onResize = () => lastSeen.set(group, measure());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [group]);

  return <span ref={ref} aria-hidden className={cn("absolute inset-0 -z-10 rounded-full", className)} />;
}
