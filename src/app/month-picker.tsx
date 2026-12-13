"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { currentMonth, formatMonth, type MonthKey } from "@/lib/month";
import { cn } from "@/lib/utils";

const shortMonth = new Intl.DateTimeFormat("nl-BE", { month: "short", timeZone: "UTC" });
const MONTHS = Array.from({ length: 12 }, (_, i) =>
  shortMonth.format(new Date(Date.UTC(2000, i, 1))).replace(".", ""),
);

/**
 * The month in the month switcher, as a button: it opens a small calendar of
 * months with its own year arrows, so a month far away is two taps instead of
 * a long row of "previous". Every month is a plain link, like the arrows.
 */
export function MonthPicker({ month, basePath }: { month: MonthKey; basePath: string }) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const now = currentMonth();

  // Close on a tap outside or on Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = () => {
    // Always open on the year being viewed.
    setYear(Number(month.slice(0, 4)));
    setOpen((o) => !o);
  };
  const href = (m: MonthKey) => (m === now ? basePath : `${basePath}?month=${m}`);

  return (
    <div ref={wrapper} className="relative">
      <button
        ref={button}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`${formatMonth(month)} — andere maand kiezen`}
        className={cn(
          buttonVariants({ variant: "ghost" }),
          "h-9 min-w-44 px-3 tabular-nums [&_svg]:text-muted-foreground",
        )}
      >
        <CalendarDays />
        {formatMonth(month)}
        <ChevronDown className={cn("transition-transform", open && "rotate-180")} />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Maand kiezen"
          className="absolute left-1/2 top-full z-40 mt-2 w-72 -translate-x-1/2 rounded-xl border border-border bg-card p-3 shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setYear((y) => y - 1)}
              aria-label="Vorig jaar"
              className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}
            >
              <ChevronLeft />
            </button>
            <span className="font-medium tabular-nums" aria-live="polite">
              {year}
            </span>
            <button
              type="button"
              onClick={() => setYear((y) => y + 1)}
              aria-label="Volgend jaar"
              className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}
            >
              <ChevronRight />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {MONTHS.map((name, i) => {
              const m = `${year}-${String(i + 1).padStart(2, "0")}`;
              const selected = m === month;
              const isNow = m === now;
              return (
                <Link
                  key={m}
                  href={href(m)}
                  onClick={() => setOpen(false)}
                  autoFocus={selected}
                  aria-current={selected ? "date" : undefined}
                  aria-label={`${formatMonth(m)}${isNow ? " (deze maand)" : ""}`}
                  className={cn(
                    "relative flex h-10 items-center justify-center rounded-lg text-sm font-medium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted hover:bg-primary/15",
                    isNow && !selected && "ring-1 ring-inset ring-primary text-primary",
                  )}
                >
                  {name}
                </Link>
              );
            })}
          </div>

          {month !== now ? (
            <Link
              href={basePath}
              onClick={() => setOpen(false)}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-3 w-full")}
            >
              Naar deze maand
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
