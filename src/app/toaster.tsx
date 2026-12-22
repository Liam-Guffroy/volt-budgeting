"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastTone = "info" | "success" | "warning" | "danger";

export interface ToastInput {
  message: string;
  tone?: ToastTone;
  /** One button, e.g. "Ongedaan maken". The toast closes when it's pressed. */
  action?: { label: string; run: () => unknown };
  /** How long it stays, in ms. */
  duration?: number;
}

interface Toast extends ToastInput {
  id: number;
  /** On its way out: still drawn, no longer counted. */
  leaving?: boolean;
}

/** As long as the .toast transition in globals.css. */
const LEAVE_MS = 180;

/** A toast's countdown, which can stop and carry on where it left off. */
interface Countdown {
  timer: number | undefined;
  remaining: number;
  startedAt: number;
  /** Paused for each of: a finger or pointer on it, focus inside it. */
  holds: Set<string>;
}

const EVENT = "volt:toast";
let nextId = 1;

/** Show a short message at the bottom of the screen, from any client code. */
export function showToast(toast: ToastInput): void {
  window.dispatchEvent(new CustomEvent<Toast>(EVENT, { detail: { ...toast, id: nextId++ } }));
}

const ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: AlertTriangle,
} as const;

const ICON_COLOR: Record<ToastTone, string> = {
  info: "text-muted-foreground",
  success: "text-primary",
  warning: "text-[var(--color-warning)]",
  danger: "text-[var(--color-negative)]",
};

/**
 * The toasts themselves: bottom centre, above the phone's tab bar, newest at
 * the bottom, at most three. Lives in the root layout, outside #app-root, so a
 * toast survives the page refreshing underneath it. Announced politely to
 * screen readers.
 */
export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef(new Map<number, Countdown>());

  const dismiss = (id: number) => {
    window.clearTimeout(timers.current.get(id)?.timer);
    timers.current.delete(id);
    setToasts((all) => all.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    window.setTimeout(() => setToasts((all) => all.filter((t) => t.id !== id)), LEAVE_MS);
  };

  // A toast doesn't run out while you're touching or tabbing through it, or
  // while the app is in the background, so the undo button can't slip away.
  const run = (id: number) => {
    const c = timers.current.get(id);
    if (!c || c.timer !== undefined || c.holds.size > 0 || document.hidden) return;
    c.startedAt = Date.now();
    c.timer = window.setTimeout(() => dismiss(id), c.remaining);
  };
  const stop = (id: number) => {
    const c = timers.current.get(id);
    if (!c || c.timer === undefined) return;
    window.clearTimeout(c.timer);
    c.timer = undefined;
    c.remaining = Math.max(1200, c.remaining - (Date.now() - c.startedAt));
  };
  const hold = (id: number, why: string) => {
    timers.current.get(id)?.holds.add(why);
    stop(id);
  };
  const release = (id: number, why: string) => {
    timers.current.get(id)?.holds.delete(why);
    run(id);
  };

  useEffect(() => {
    const live = timers.current;
    const onToast = (e: Event) => {
      const toast = (e as CustomEvent<Toast>).detail;
      setToasts((all) => {
        // The oldest of four goes, timer and all.
        for (const old of all.slice(0, -2)) {
          window.clearTimeout(live.get(old.id)?.timer);
          live.delete(old.id);
        }
        return [...all.slice(-2), toast];
      });
      live.set(toast.id, {
        timer: undefined,
        remaining: toast.duration ?? (toast.action ? 7000 : 4500),
        startedAt: 0,
        holds: new Set(),
      });
      run(toast.id);
    };
    const onVisibility = () => {
      for (const id of live.keys()) (document.hidden ? stop : run)(id);
    };
    window.addEventListener(EVENT, onToast);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener(EVENT, onToast);
      document.removeEventListener("visibilitychange", onVisibility);
      for (const c of live.values()) window.clearTimeout(c.timer);
      live.clear();
    };
    // run/stop only touch refs and setState, so they're stable in practice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6"
    >
      {toasts.map((t) => {
        const tone = t.tone ?? "info";
        const Icon = ICONS[tone];
        return (
          <div
            key={t.id}
            role="status"
            data-leaving={t.leaving || undefined}
            onPointerEnter={() => hold(t.id, "pointer")}
            onPointerLeave={() => release(t.id, "pointer")}
            onFocus={() => hold(t.id, "focus")}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) release(t.id, "focus");
            }}
            className="toast pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl border border-border bg-card py-2.5 pl-4 pr-2 text-sm shadow-lg"
          >
            <Icon className={cn("size-[18px] shrink-0", ICON_COLOR[tone])} aria-hidden />
            <p className="min-w-0 flex-1">{t.message}</p>
            {t.action ? (
              <button
                type="button"
                onClick={() => {
                  if (t.leaving) return;
                  dismiss(t.id);
                  t.action?.run();
                }}
                className="shrink-0 rounded-lg px-2.5 py-1.5 font-semibold text-primary transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t.action.label}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Sluiten"
              className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
