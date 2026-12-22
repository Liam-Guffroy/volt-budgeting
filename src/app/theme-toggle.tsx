"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { applyThemeColor } from "@/lib/theme";
import { calm, EASE_MOVE } from "./motion/calm";

/**
 * Light/dark toggle. The actual theme class is applied before paint by the
 * inline script in layout.tsx; this just flips it and remembers the choice.
 *
 * Starts as `null` (unknown) so the server and first client render agree —
 * the real state is read from <html> in an effect after mount.
 *
 * `withLabel` renders it as a full-width menu row (the mobile drawer) instead
 * of an icon button.
 */
export function ThemeToggle({ withLabel = false }: { withLabel?: boolean }) {
  const [dark, setDark] = useState<boolean | null>(null);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  /** The new theme spreads out from the button, where the browser can. */
  function toggle(e: React.MouseEvent<HTMLElement>) {
    if (!document.startViewTransition || calm()) return flip();
    const box = e.currentTarget.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const change = document.startViewTransition(flip);
    change.ready.then(
      () =>
        document.documentElement.animate(
          { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
          { duration: 420, easing: EASE_MOVE, pseudoElement: "::view-transition-new(root)" },
        ),
      () => {}, // skipped (another press, a hidden tab): the theme changed all the same
    );
  }

  function flip() {
    const next = !document.documentElement.classList.contains("dark");
    // Swap every colour at once: with their colour transitions running, parts
    // of the page would fade over at different speeds.
    const root = document.documentElement;
    root.classList.add("theme-switching");
    root.classList.toggle("dark", next);
    applyThemeColor(next);
    void root.offsetHeight; // apply the new colours before transitions return
    requestAnimationFrame(() => root.classList.remove("theme-switching"));
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {
      // ignore unavailable storage (private mode, etc.)
    }
    setDark(next);
  }

  if (withLabel) {
    return (
      <button
        type="button"
        onClick={toggle}
        className="flex h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {dark ? (
          <Sun className="size-[18px] shrink-0 text-muted-foreground" />
        ) : (
          <Moon className="size-[18px] shrink-0 text-muted-foreground" />
        )}
        {dark ? "Licht thema" : "Donker thema"}
      </button>
    );
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label="Thema wisselen"
      title="Licht / donker"
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}
