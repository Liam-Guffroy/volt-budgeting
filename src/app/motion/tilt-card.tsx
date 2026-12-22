"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";
import { calm } from "./calm";

/** Degrees at the edges. Little: the numbers on it have to stay readable. */
const MOST = 3;

/**
 * The green card leans a little towards the mouse, with a soft light under it.
 * Mouse only; on touch and with reduced motion it is an ordinary section.
 */
export function TiltCard({ className, children, ...rest }: React.ComponentProps<"section">) {
  const ref = useRef<HTMLElement>(null);

  return (
    // The outer box doesn't move, so the pointer can't fall off the edge.
    <div
      className="[perspective:900px]"
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el || e.pointerType !== "mouse" || calm()) return;
        const box = e.currentTarget.getBoundingClientRect();
        const x = (e.clientX - box.left) / box.width;
        const y = (e.clientY - box.top) / box.height;
        el.style.setProperty("--light-x", `${x * 100}%`);
        el.style.setProperty("--light-y", `${y * 100}%`);
        el.style.transform = `rotateX(${(0.5 - y) * 2 * MOST}deg) rotateY(${(x - 0.5) * 2 * MOST}deg)`;
        el.dataset.lit = "";
      }}
      onPointerLeave={() => {
        const el = ref.current;
        if (!el) return;
        el.style.transform = "";
        delete el.dataset.lit;
      }}
    >
      <section ref={ref} className={cn("tilt-card", className)} {...rest}>
        {children}
      </section>
    </div>
  );
}
