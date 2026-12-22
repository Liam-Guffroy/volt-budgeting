"use client";

import { useEffect, useRef } from "react";
import { confetti } from "../motion/confetti";

const KEY = "volt:goals-reached";

/** Confetti the first time this device shows a goal as reached, and only then. */
export function GoalParty({ id, done }: { id: number; done: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = (): number[] => {
      try {
        const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
        return Array.isArray(saved) ? saved : [];
      } catch {
        return [];
      }
    };
    const save = (ids: number[]) => {
      try {
        localStorage.setItem(KEY, JSON.stringify(ids));
        return true;
      } catch {
        return false; // can't remember it, so don't celebrate on every visit
      }
    };
    if (!done) {
      // Raised or spent from: reaching it again counts again.
      if (read().includes(id)) save(read().filter((g) => g !== id));
      return;
    }
    if (read().includes(id)) return;
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      const box = entry.boundingClientRect;
      if (save([...read(), id])) confetti(box.left, box.top);
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [id, done]);

  return <span ref={ref} aria-hidden className="absolute left-1/2 top-1/2 size-px" />;
}
