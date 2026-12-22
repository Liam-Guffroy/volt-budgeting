"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * Holds a chart's drawing animation (`.grow-x`, `.grow-y`, `.wipe-in`, `.sweep`
 * in globals.css) until the chart is on screen, so you don't miss it further
 * down the page. Only the marks are drawn; the card, text and numbers around
 * them are there from the start. Without script it simply plays at once.
 */
export function DrawIn({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || el.getBoundingClientRect().top < window.innerHeight * 0.9) return;
    el.dataset.wait = "";
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        delete el.dataset.wait;
        seen.disconnect();
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
