"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { Check } from "lucide-react";

/**
 * True for a moment after a form action succeeded, for a "Toegevoegd ✓"
 * label. Worked out from the result itself (not set by an effect), so the
 * label goes straight from "Bezig…" to "Toegevoegd" with no flash of the
 * idle text in between. The result on first render never counts.
 */
export function useJustSaved(state: { ok?: boolean }, ms = 1600): boolean {
  const initial = useRef(state);
  const [expired, setExpired] = useState<object | null>(null);

  useEffect(() => {
    if (state === initial.current || !state.ok) return;
    const timer = window.setTimeout(() => setExpired(state), ms);
    return () => window.clearTimeout(timer);
  }, [state, ms]);

  return state !== initial.current && state.ok === true && expired !== state;
}

/**
 * After a refused submit, mark the field that was wrong red and shake it (the amount when the
 * message is about "bedrag", else the first field given) and put the cursor
 * in it. Each new failed result shakes again, even with the same message.
 */
export function useShakeOnError(
  state: { error?: string },
  fields: { name?: RefObject<HTMLElement | null>; amount?: RefObject<HTMLElement | null> },
): void {
  const { name, amount } = fields;
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!state.error) return;
    const el =
      (/bedrag/i.test(state.error) ? amount?.current : null) ??
      name?.current ??
      amount?.current;
    if (!el) return;
    // Red until you change it, so the field stays marked even with reduced
    // motion, where the shake is switched off.
    el.setAttribute("aria-invalid", "true");
    el.addEventListener("input", () => el.removeAttribute("aria-invalid"), { once: true });
    el.classList.remove("shake");
    void el.offsetWidth; // restart the animation
    el.classList.add("shake");
    el.addEventListener("animationend", () => el.classList.remove("shake"), { once: true });
    el.focus({ preventScroll: true });
  }, [state, name, amount]);
}

/**
 * A submit button's label that changes with the request: idle ("Toevoegen"),
 * busy ("Bezig…"), done ("Toegevoegd" with a check that draws itself). Each
 * change blurs in briefly (.swap-in); the very first label doesn't.
 */
export function SubmitLabel({
  pending,
  saved,
  idle,
  done,
}: {
  pending: boolean;
  saved: boolean;
  idle: string;
  done: string;
}) {
  const changed = useRef(false);
  const key = pending ? "busy" : saved ? "done" : "idle";
  if (key !== "idle") changed.current = true;

  return (
    <span key={key} className={changed.current ? "swap-in inline-flex items-center gap-1.5" : "inline-flex items-center gap-1.5"}>
      {key === "busy" ? (
        "Bezig…"
      ) : key === "done" ? (
        <>
          <Check className="draw-check" strokeWidth={2.5} aria-hidden />
          {done}
        </>
      ) : (
        idle
      )}
    </span>
  );
}
