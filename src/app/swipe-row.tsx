"use client";

import { useRef, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** How far (px) a swipe has to go before letting go does something. */
const ARM_AT = 96;

type Phase = "idle" | "pending" | "swiping" | "settling" | "leaving";

/**
 * A list row you can swipe on a touch screen: left to delete, right to edit.
 * The action shows underneath as the row slides; past ~100px it's "armed"
 * (bigger icon, a tick of vibration on Android) and letting go does it. Less
 * than that springs back. Vertical scrolling is left alone: the swipe only
 * starts once the finger clearly moves sideways.
 *
 * Mouse and keyboard users keep the row's own buttons; this only adds a
 * faster way on phones. `onDelete` should press the row's delete button, so
 * the usual undo toast follows.
 */
export function SwipeRow({
  onEdit,
  onDelete,
  className,
  children,
}: {
  onEdit: () => void;
  onDelete: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  const [x, setX] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const start = useRef({ x: 0, y: 0, id: -1 });
  const armed = useRef(false);
  const row = useRef<HTMLLIElement>(null);

  function onPointerDown(e: React.PointerEvent) {
    if (e.pointerType !== "touch" || phase === "leaving") return;
    // Not when the touch starts on a field or button inside the row.
    if ((e.target as HTMLElement).closest("input, select, textarea")) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    armed.current = false;
    setPhase("pending");
  }

  function onPointerMove(e: React.PointerEvent) {
    if (e.pointerId !== start.current.id) return;
    const dx = e.clientX - start.current.x;
    const dy = e.clientY - start.current.y;
    if (phase === "pending") {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        // Keep getting the moves even when the finger leaves the row. (Can
        // throw if the pointer is already gone; the swipe works without it.)
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        setPhase("swiping");
      } else if (Math.abs(dy) > 10) {
        setPhase("idle");
      }
      return;
    }
    if (phase !== "swiping") return;
    // A little resistance past the point where it arms.
    const over = Math.max(Math.abs(dx) - ARM_AT, 0);
    const eased = Math.sign(dx) * (Math.min(Math.abs(dx), ARM_AT) + over * 0.5);
    const nowArmed = Math.abs(dx) >= ARM_AT;
    if (nowArmed !== armed.current) {
      armed.current = nowArmed;
      if (nowArmed) navigator.vibrate?.(8);
    }
    setX(eased);
  }

  function onPointerUp(e: React.PointerEvent) {
    if (e.pointerId !== start.current.id) return;
    if (phase !== "swiping") {
      setPhase("idle");
      return;
    }
    if (armed.current && x < 0) {
      // Slide out, then delete; the row disappears when the list refreshes.
      // If it's still there after a while (the delete failed), it comes back.
      setPhase("leaving");
      setX(-(row.current?.offsetWidth ?? 400));
      window.setTimeout(onDelete, 180);
      window.setTimeout(() => {
        setPhase("settling");
        setX(0);
      }, 2500);
      return;
    }
    if (armed.current && x > 0) onEdit();
    setPhase("settling");
    setX(0);
    // If nothing moved there is no transition to end; don't stay stuck.
    window.setTimeout(() => setPhase((p) => (p === "settling" ? "idle" : p)), 300);
  }

  // The browser took the touch over (or it was interrupted): never act on
  // that, just slide back.
  function onPointerCancel(e: React.PointerEvent) {
    if (e.pointerId !== start.current.id || phase === "leaving") return;
    armed.current = false;
    setPhase(x === 0 ? "idle" : "settling");
    setX(0);
    window.setTimeout(() => setPhase((p) => (p === "settling" ? "idle" : p)), 300);
  }

  const showing = x > 0 ? "edit" : x < 0 ? "delete" : null;
  const isArmed = Math.abs(x) >= ARM_AT;

  return (
    <li
      ref={row}
      className="relative touch-pan-y overflow-hidden"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      // A swipe is not a tap: don't let it press whatever it started on.
      onClickCapture={(e) => {
        // (Only real taps: onDelete presses the delete button from code.)
        if (e.isTrusted && (phase === "settling" || phase === "leaving")) e.stopPropagation();
      }}
    >
      {showing ? (
        <div
          aria-hidden
          className={cn(
            "absolute inset-0 flex items-center px-6",
            showing === "edit"
              ? "justify-start bg-primary text-primary-foreground"
              : "justify-end bg-negative text-white",
          )}
        >
          <span
            className={cn(
              "flex items-center transition-[scale,opacity] duration-150 ease-out",
              isArmed ? "scale-110 opacity-100" : "scale-90 opacity-70",
            )}
          >
            {/* Icon only: the strip that shows mid-swipe is narrow. */}
            {showing === "edit" ? <Pencil className="size-6" /> : <Trash2 className="size-6" />}
          </span>
        </div>
      ) : null}
      <div
        className={cn("relative bg-card", className)}
        style={{
          translate: x ? `${x}px 0` : undefined,
          transition:
            phase === "swiping" || phase === "pending"
              ? "none"
              : "translate 220ms cubic-bezier(0.645, 0.045, 0.355, 1)",
        }}
        onTransitionEnd={() => {
          if (phase === "settling") setPhase("idle");
        }}
      >
        {children}
      </div>
    </li>
  );
}
