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
  const timers = useRef(new Map<number, number>());

  useEffect(() => {
    const live = timers.current;
    const close = (id: number) => {
      window.clearTimeout(live.get(id));
      live.delete(id);
      setToasts((all) => all.filter((t) => t.id !== id));
    };
    const onToast = (e: Event) => {
      const toast = (e as CustomEvent<Toast>).detail;
      setToasts((all) => [...all.slice(-2), toast]);
      live.set(
        toast.id,
        window.setTimeout(() => close(toast.id), toast.duration ?? (toast.action ? 7000 : 4500)),
      );
    };
    window.addEventListener(EVENT, onToast);
    return () => {
      window.removeEventListener(EVENT, onToast);
      for (const timer of live.values()) window.clearTimeout(timer);
      live.clear();
    };
  }, []);

  const dismiss = (id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((all) => all.filter((t) => t.id !== id));
  };

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6"
    >
      {toasts.map((t) => {
        const tone = t.tone ?? "info";
        const Icon = ICONS[tone];
        return (
          <div
            key={t.id}
            role="status"
            className="toast pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl border border-border bg-card py-2.5 pl-4 pr-2 text-sm shadow-lg"
          >
            <Icon className={cn("size-[18px] shrink-0", ICON_COLOR[tone])} aria-hidden />
            <p className="min-w-0 flex-1">{t.message}</p>
            {t.action ? (
              <button
                type="button"
                onClick={() => {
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
