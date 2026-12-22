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

/** The month last on screen (every month has a picker of its own). */
let lastMonth: MonthKey | null = null;

/**
 * The month in the month switcher, as a button: it opens a small calendar of
 * months with its own year arrows, so a month far away is two taps instead of
 * a long row of "previous". Every month is a plain link, like the arrows.
 * The year in its header opens a grid of years, for jumping further.
 */
export function MonthPicker({ month, basePath }: { month: MonthKey; basePath: string }) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  // "months": the 12 months of `year`; "years": a page of 12 years to pick from.
  const [view, setView] = useState<"months" | "years">("months");
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const now = currentMonth();
  // Which side the month was reached from: the name comes in from there.
  const [step] = useState(() => (!lastMonth || lastMonth === month ? 0 : month > lastMonth ? 1 : -1));
  useEffect(() => {
    lastMonth = month;
  }, [month]);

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
    setView("months");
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
        aria-label={`${formatMonth(month)}, andere maand kiezen`}
        className={cn(
          buttonVariants({ variant: "ghost" }),
          "h-10 min-w-44 px-3 tabular-nums [&_svg]:text-muted-foreground",
        )}
      >
        <CalendarDays />
        <span key={month} className={step ? "step-in" : undefined} style={{ "--step": step } as React.CSSProperties}>
          {formatMonth(month)}
        </span>
        <ChevronDown className={cn("transition-transform", open && "rotate-180")} />
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Maand kiezen"
          className="popover-in absolute left-1/2 top-full z-40 mt-2 w-72 -translate-x-1/2 rounded-3xl border border-border bg-card p-3 shadow-xl"
        >
          {view === "months" ? (
            <>
              <div className="mb-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setYear((y) => y - 1)}
                  aria-label="Vorig jaar"
                  className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}
                >
                  <ChevronLeft />
                </button>
                <button
                  type="button"
                  onClick={() => setView("years")}
                  aria-label={`${year}, ander jaar kiezen`}
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "sm" }),
                    "tabular-nums text-base [&_svg]:text-muted-foreground",
                  )}
                >
                  {year}
                  <ChevronDown />
                </button>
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
                        CELL,
                        selected ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-primary/15",
                        isNow && !selected && "ring-1 ring-inset ring-primary text-primary",
                      )}
                    >
                      {name}
                    </Link>
                  );
                })}
              </div>
            </>
          ) : (
            <YearGrid
              year={year}
              viewedYear={Number(month.slice(0, 4))}
              thisYear={Number(now.slice(0, 4))}
              onPick={(y) => {
                setYear(y);
                setView("months");
              }}
            />
          )}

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

const CELL =
  "relative flex h-10 items-center justify-center rounded-xl text-sm font-medium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Twelve years at a time, starting on a multiple of 12 so a page stays put
 * while browsing; the arrows turn whole pages. Picking a year goes back to
 * that year's months.
 */
function YearGrid({
  year,
  viewedYear,
  thisYear,
  onPick,
}: {
  year: number;
  viewedYear: number;
  thisYear: number;
  onPick: (year: number) => void;
}) {
  const [first, setFirst] = useState(() => year - (((year % 12) + 12) % 12));
  const years = Array.from({ length: 12 }, (_, i) => first + i);

  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setFirst((f) => f - 12)}
          aria-label="Vorige jaren"
          className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}
        >
          <ChevronLeft />
        </button>
        <span className="font-medium tabular-nums" aria-live="polite">
          {first} – {first + 11}
        </span>
        <button
          type="button"
          onClick={() => setFirst((f) => f + 12)}
          aria-label="Volgende jaren"
          className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}
        >
          <ChevronRight />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {years.map((y) => {
          const selected = y === viewedYear;
          const isNow = y === thisYear;
          return (
            <button
              key={y}
              type="button"
              onClick={() => onPick(y)}
              autoFocus={y === year}
              aria-current={selected ? "date" : undefined}
              className={cn(
                CELL,
                "tabular-nums",
                selected ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-primary/15",
                isNow && !selected && "ring-1 ring-inset ring-primary text-primary",
              )}
            >
              {y}
            </button>
          );
        })}
      </div>
    </>
  );
}
