"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { quickAddKey } from "@/lib/quick-adds";
import { cn } from "@/lib/utils";
import { linkCategory, unlinkCategory } from "../actions";
import { showToast } from "../toaster";

/** Touch: hold this long before a name lifts, so a swipe still scrolls. */
const LONG_PRESS = 300;
/** Mouse: move this far (px) before it counts as a drag rather than a click. */
const SLOP = 6;

/** Put a name in a category (`to`), or take it out of any (`null`). */
async function moveName(name: string, to: string | null): Promise<string | null> {
  const fd = new FormData();
  if (to === null) {
    fd.set("key", quickAddKey(name));
    await unlinkCategory(fd);
    return null;
  }
  fd.set("name", name);
  fd.set("category", to);
  const res = await linkCategory({}, fd);
  return res.error ?? null;
}

const sameCategory = (a: string | null, b: string | null) =>
  quickAddKey(a ?? "") === quickAddKey(b ?? "");

/**
 * A name chip you can drag onto a category card (anything marked
 * `data-drop-target data-category="…"`; an empty category means "no
 * category"). With a mouse it lifts as soon as it moves; on a touch screen
 * after holding it briefly, so scrolling past it still works. A copy follows
 * the pointer, the card under it lights up, and near the top or bottom of the
 * screen the page scrolls along. Escape or dropping elsewhere puts it back.
 *
 * The forms on the page do the same thing for keyboard users.
 */
export function DraggableName({
  name,
  from,
  className,
  children,
}: {
  name: string;
  /** The category it is in now, or null. */
  from: string | null;
  className?: string;
  children: React.ReactNode;
}) {
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null);
  const [busy, startTransition] = useTransition();
  const el = useRef<HTMLDivElement>(null);
  const s = useRef({
    id: -1,
    x: 0,
    y: 0,
    px: 0,
    py: 0,
    timer: 0,
    raf: 0,
    active: false,
    dragged: false,
    over: null as HTMLElement | null,
    onKey: null as ((e: KeyboardEvent) => void) | null,
  });

  // While dragging on a touch screen, the finger must not scroll the page.
  // This needs a non-passive listener that is there before the touch starts.
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const block = (e: TouchEvent) => {
      if (s.current.active) e.preventDefault();
    };
    node.addEventListener("touchmove", block, { passive: false });
    return () => node.removeEventListener("touchmove", block);
  }, []);

  // Clean up if the chip disappears mid-drag (the page refreshed).
  useEffect(
    () => () => {
      stop();
    },
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );

  function track(x: number, y: number) {
    const st = s.current;
    st.px = x;
    st.py = y;
    const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop-target]");
    // Its own place is not a target.
    const target = hit && !sameCategory(hit.dataset.category || null, from) ? hit : null;
    if (target !== st.over) {
      st.over?.removeAttribute("data-drop-over");
      target?.setAttribute("data-drop-over", "");
      st.over = target;
    }
  }

  function begin(x: number, y: number) {
    const st = s.current;
    st.active = true;
    st.dragged = true;
    navigator.vibrate?.(10);
    document.documentElement.setAttribute("data-dragging", "");
    st.onKey = (e) => {
      if (e.key === "Escape") stop();
    };
    window.addEventListener("keydown", st.onKey);
    setGhost({ x, y });
    track(x, y);
    // Scroll along near the edges, faster the closer to the edge (up to
    // ~1.2px per ms). Time-based, so slow frames don't slow it down.
    const edge = 100;
    let last = performance.now();
    const tick = (now: number) => {
      if (!st.active) return;
      const dt = Math.min(now - last, 64);
      last = now;
      const depth =
        st.py < edge
          ? -(edge - st.py)
          : st.py > innerHeight - edge
            ? st.py - innerHeight + edge
            : 0;
      if (depth) {
        window.scrollBy(0, (depth / edge) * 1.2 * dt);
        track(st.px, st.py);
      }
      st.raf = requestAnimationFrame(tick);
    };
    st.raf = requestAnimationFrame(tick);
  }

  /** Ends any drag; returns where it was dropped, if anywhere. */
  function stop(): HTMLElement | null {
    const st = s.current;
    clearTimeout(st.timer);
    cancelAnimationFrame(st.raf);
    if (st.onKey) window.removeEventListener("keydown", st.onKey);
    st.onKey = null;
    const target = st.over;
    st.over?.removeAttribute("data-drop-over");
    st.over = null;
    const was = st.active;
    st.active = false;
    st.id = -1;
    if (was) document.documentElement.removeAttribute("data-dragging");
    setGhost(null);
    return was ? target : null;
  }

  function drop() {
    const target = stop();
    if (!target) return;
    const to = target.dataset.category || null;
    startTransition(async () => {
      const error = await moveName(name, to);
      if (error) {
        showToast({ message: error, tone: "danger" });
        return;
      }
      showToast({
        message: to ? `${name} zit nu in ${to}` : `${name} zit niet meer in ${from}`,
        tone: "success",
        action: {
          label: "Ongedaan maken",
          run: async () => {
            await moveName(name, from);
          },
        },
      });
    });
  }

  return (
    <>
      <div
        ref={el}
        className={cn(
          "cursor-grab touch-manipulation select-none [-webkit-touch-callout:none]",
          ghost && "opacity-40",
          busy && "animate-pulse opacity-60",
          className,
        )}
        onPointerDown={(e) => {
          if (e.button !== 0 || busy) return;
          if ((e.target as HTMLElement).closest("[data-no-drag]")) return;
          const st = s.current;
          Object.assign(st, { id: e.pointerId, x: e.clientX, y: e.clientY, dragged: false });
          if (e.pointerType === "touch") {
            const id = e.pointerId;
            st.timer = window.setTimeout(() => {
              if (st.id === id) begin(st.x, st.y);
            }, LONG_PRESS);
          }
        }}
        onPointerMove={(e) => {
          const st = s.current;
          if (e.pointerId !== st.id) return;
          if (!st.active) {
            if (Math.hypot(e.clientX - st.x, e.clientY - st.y) <= SLOP) return;
            if (e.pointerType === "touch") {
              // Moved before the hold: that's a scroll, not a drag.
              clearTimeout(st.timer);
              st.id = -1;
              return;
            }
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {}
            begin(e.clientX, e.clientY);
          }
          setGhost({ x: e.clientX, y: e.clientY });
          track(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.pointerId !== s.current.id) return;
          if (s.current.active) drop();
          else stop();
        }}
        onPointerCancel={(e) => {
          if (e.pointerId === s.current.id) stop();
        }}
        // A drag is not a tap: don't let it press the chip's button.
        onClickCapture={(e) => {
          if (s.current.dragged) {
            e.preventDefault();
            e.stopPropagation();
            s.current.dragged = false;
          }
        }}
        // Android's long-press menu would interrupt the drag.
        onContextMenu={(e) => {
          if (s.current.active || s.current.id !== -1) e.preventDefault();
        }}
      >
        {children}
      </div>
      {ghost
        ? createPortal(
            <div
              aria-hidden
              className="pointer-events-none fixed left-0 top-0 z-[100] whitespace-nowrap rounded-full bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground shadow-lg"
              // Above the finger, so it stays visible.
              style={{
                translate: `${ghost.x}px ${ghost.y}px`,
                transform: "translate(-50%, -140%) rotate(-2deg)",
              }}
            >
              {name}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
