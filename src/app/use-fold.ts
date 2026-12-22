"use client";

import { useEffect, useState } from "react";
import { COLLAPSE_COOKIE, parseCollapsed, serializeCollapsed } from "@/lib/collapse";

/** Read the cookie fresh on each toggle, so two sections never clobber each other. */
function remember(id: string, listed: boolean) {
  const current = document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${COLLAPSE_COOKIE}=`))
    ?.slice(COLLAPSE_COOKIE.length + 1);

  const ids = parseCollapsed(current);
  if (listed) ids.add(id);
  else ids.delete(id);

  document.cookie = `${COLLAPSE_COOKIE}=${serializeCollapsed(ids)}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * Something that folds away and remembers it. `usuallyOpen` is its state for
 * someone who never touched it; a link to "#<id>" opens it.
 */
export function useFold(id: string, initialOpen: boolean, usuallyOpen = true) {
  const [open, setOpen] = useState(initialOpen);
  // "Settled" once the slide has finished: only then may content (focus
  // rings, date pickers) show past the edges.
  const [settled, setSettled] = useState(true);

  function toggle() {
    const next = !open;
    setOpen(next);
    // With reduced motion there is no slide, so no transitionend to wait for.
    setSettled(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    remember(id, next !== usuallyOpen);
  }

  useEffect(() => {
    const onHash = () => {
      if (window.location.hash === `#${id}`) {
        setOpen(true);
        setSettled(true);
        remember(id, !usuallyOpen);
      }
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [id, usuallyOpen]);

  return {
    open,
    toggle,
    /** For the folding element (.fold in globals.css); shut it is `inert`. */
    fold: {
      "data-open": open,
      "data-settled": settled,
      inert: !open,
      onTransitionEnd: (e: React.TransitionEvent) => {
        if (e.target === e.currentTarget) setSettled(true);
      },
    },
  };
}
