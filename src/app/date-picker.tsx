"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { todayKey, type DayKey } from "@/lib/month";
import { cn } from "@/lib/utils";

const longDate = new Intl.DateTimeFormat("nl-BE", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const shortDate = new Intl.DateTimeFormat("nl-BE", { day: "numeric", month: "short", timeZone: "UTC" });
const monthTitle = new Intl.DateTimeFormat("nl-BE", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dayName = new Intl.DateTimeFormat("nl-BE", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const shortMonth = new Intl.DateTimeFormat("nl-BE", { month: "short", timeZone: "UTC" });
const MONTHS = Array.from({ length: 12 }, (_, i) =>
  shortMonth.format(new Date(Date.UTC(2000, i, 1))).replace(".", ""),
);
const WEEKDAYS = ["ma", "di", "wo", "do", "vr", "za", "zo"];

// Day keys and UTC dates, so no time zone can shift a day.
const toDate = (d: DayKey) => new Date(`${d}T00:00:00Z`);
const toKey = (d: Date) => d.toISOString().slice(0, 10) as DayKey;
const addDays = (d: DayKey, n: number) => {
  const date = toDate(d);
  date.setUTCDate(date.getUTCDate() + n);
  return toKey(date);
};
/** The same day in another month, clamped to that month's length (31 jan → 28 feb). */
const addMonths = (d: DayKey, n: number) => {
  const date = toDate(d);
  const day = date.getUTCDate();
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return toKey(target);
};
/** "14 dec" this year, "14 dec 2025" any other: fits a narrow field. */
const fieldDate = (d: DayKey, today: DayKey) =>
  (d.slice(0, 4) === today.slice(0, 4) ? shortDate : longDate).format(toDate(d)).replace(".", "");
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * A date field in Volt's own style, the same family as the month picker: a
 * field-shaped button that opens a month calendar (weeks start on Monday).
 * The month title opens a grid of months for bigger jumps. Days outside
 * `min`/`max` can't be picked.
 *
 * The value goes out through a hidden input named `name`, so it works in a
 * plain form action like the native date field did; a form reset puts it back
 * to `defaultValue`. `id` lands on the button, so a <label htmlFor> works.
 * Keyboard: arrows move a day or a week, PageUp/PageDown a month, Enter
 * picks, Escape closes.
 */
export function DatePicker({
  id,
  name,
  defaultValue = "",
  min,
  max,
  optional = false,
  placeholder = "Kies een datum",
  className,
  "aria-label": ariaLabel,
}: {
  id?: string;
  name: string;
  defaultValue?: DayKey | "";
  min?: DayKey;
  max?: DayKey;
  /** Shows "Wissen", for a date that may stay empty. */
  optional?: boolean;
  placeholder?: string;
  className?: string;
  "aria-label"?: string;
}) {
  const [value, setValue] = useState<DayKey | "">(defaultValue);
  const [open, setOpen] = useState(false);
  // The day with keyboard focus; its month is the one on screen.
  const [cursor, setCursor] = useState<DayKey>(() => defaultValue || todayKey());
  const [view, setView] = useState<"days" | "months">("days");
  // Where the calendar sits on screen (it is position: fixed, see below).
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const today = todayKey();

  const inRange = (d: DayKey) => (!min || d >= min) && (!max || d <= max);
  const clamp = (d: DayKey): DayKey => (min && d < min ? min : max && d > max ? max : d);

  // A form reset (after a successful add) restores the starting date.
  useEffect(() => {
    const form = hidden.current?.form;
    if (!form) return;
    const onReset = () => setValue(defaultValue);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [defaultValue]);

  // Close on a tap outside or on Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // The calendar is fixed to the screen rather than placed inside the page,
  // so a card with overflow: hidden (the lists) can't cut it off. It goes
  // under its button, or above when there's no room below, and stays inside
  // the screen's width. Kept in place while the page scrolls.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const t = trigger.current?.getBoundingClientRect();
      const p = panel.current;
      if (!t || !p) return;
      const w = p.offsetWidth;
      const h = p.offsetHeight;
      const below = t.bottom + 8;
      const top = below + h > window.innerHeight - 8 && t.top - 8 - h > 8 ? t.top - 8 - h : below;
      const left = Math.min(Math.max(8, t.left), window.innerWidth - w - 8);
      setPos({ top, left });
    };
    place();
    window.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
    };
  }, [open, view]);

  // Follow the keyboard cursor with focus (not on every scroll update).
  const placed = pos !== null;
  useEffect(() => {
    // Only once placed: a hidden calendar can't take focus.
    if (!open || view !== "days" || !placed) return;
    panel.current
      ?.querySelector<HTMLButtonElement>(`[data-day="${cursor}"]`)
      ?.focus({ preventScroll: true });
  }, [open, view, cursor, placed]);

  function toggle() {
    if (!open) {
      setCursor(clamp(value || today));
      setView("days");
      setPos(null);
    }
    setOpen((o) => !o);
  }

  function pick(d: DayKey | "") {
    setValue(d);
    setOpen(false);
    trigger.current?.focus();
  }

  function onGridKey(e: React.KeyboardEvent) {
    const steps: Record<string, () => DayKey> = {
      ArrowLeft: () => addDays(cursor, -1),
      ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7),
      ArrowDown: () => addDays(cursor, 7),
      PageUp: () => addMonths(cursor, -1),
      PageDown: () => addMonths(cursor, 1),
    };
    const step = steps[e.key];
    if (!step) return;
    e.preventDefault();
    setCursor(clamp(step()));
  }

  // The weeks of the cursor's month, Monday first, padded with the days of
  // the months around it.
  const first = `${cursor.slice(0, 7)}-01` as DayKey;
  const lead = (toDate(first).getUTCDay() + 6) % 7;
  const start = addDays(first, -lead);
  const daysInMonth = new Date(
    Date.UTC(Number(cursor.slice(0, 4)), Number(cursor.slice(5, 7)), 0),
  ).getUTCDate();
  const cells = Array.from({ length: Math.ceil((lead + daysInMonth) / 7) * 7 }, (_, i) =>
    addDays(start, i),
  );
  const prevMonth = addMonths(first, -1);
  const nextMonth = addMonths(first, 1);
  const canPrev = !min || addDays(first, -1) >= min;
  const canNext = !max || nextMonth <= max;

  const year = Number(cursor.slice(0, 4));

  return (
    <div ref={wrapper} className={cn("relative", className)}>
      <input ref={hidden} type="hidden" name={name} value={value} />
      <button
        ref={trigger}
        id={id}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel ? `${ariaLabel}: ${value ? longDate.format(toDate(value)) : "geen"}` : undefined}
        className={cn(
          "press flex h-11 w-full items-center gap-2 rounded-2xl border border-transparent bg-muted px-4 text-left text-sm tabular-nums focus-visible:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          open && "bg-card ring-2 ring-ring",
        )}
      >
        <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className={cn("flex-1 truncate", !value && "text-muted-foreground")}>
          {value ? fieldDate(value, today) : placeholder}
        </span>
        <ChevronDown
          className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
          aria-hidden
        />
      </button>

      {open ? (
        <div
          ref={panel}
          role="dialog"
          aria-label="Datum kiezen"
          style={pos ? { top: pos.top, left: pos.left } : { visibility: "hidden" }}
          className="popover-in fixed z-50 w-72 rounded-3xl border border-border bg-card p-3 shadow-xl"
        >
          {view === "days" ? (
            <>
              <div className="mb-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setCursor(clamp(addMonths(cursor, -1)))}
                  disabled={!canPrev}
                  aria-label={`Vorige maand, ${monthTitle.format(toDate(prevMonth))}`}
                  className={buttonVariants({ variant: "ghost", size: "icon" })}
                >
                  <ChevronLeft />
                </button>
                <button
                  type="button"
                  onClick={() => setView("months")}
                  aria-label={`${monthTitle.format(toDate(first))} — andere maand kiezen`}
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "sm" }),
                    "text-sm [&_svg]:text-muted-foreground",
                  )}
                >
                  {capitalize(monthTitle.format(toDate(first)))}
                  <ChevronDown />
                </button>
                <button
                  type="button"
                  onClick={() => setCursor(clamp(addMonths(cursor, 1)))}
                  disabled={!canNext}
                  aria-label={`Volgende maand, ${monthTitle.format(toDate(nextMonth))}`}
                  className={buttonVariants({ variant: "ghost", size: "icon" })}
                >
                  <ChevronRight />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1" role="grid" onKeyDown={onGridKey}>
                {WEEKDAYS.map((d) => (
                  <span
                    key={d}
                    aria-hidden
                    className="pb-1 text-center text-xs font-medium text-muted-foreground"
                  >
                    {d}
                  </span>
                ))}
                {cells.map((d) => {
                  const inMonth = d.slice(0, 7) === cursor.slice(0, 7);
                  const selected = d === value;
                  const isToday = d === today;
                  const allowed = inRange(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      data-day={d}
                      tabIndex={d === cursor ? 0 : -1}
                      disabled={!allowed}
                      onClick={() => pick(d)}
                      aria-pressed={selected}
                      aria-label={`${dayName.format(toDate(d))}${isToday ? " (vandaag)" : ""}`}
                      className={cn(
                        "flex h-9 items-center justify-center rounded-xl text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30",
                        selected
                          ? "bg-primary font-semibold text-primary-foreground"
                          : "hover:bg-primary/15",
                        !inMonth && !selected && "text-muted-foreground/60",
                        isToday && !selected && "font-semibold text-primary ring-1 ring-inset ring-primary",
                      )}
                    >
                      {Number(d.slice(8))}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex gap-2">
                {inRange(today) ? (
                  <button
                    type="button"
                    onClick={() => pick(today)}
                    className={cn(buttonVariants({ variant: "outline", size: "sm" }), "flex-1")}
                  >
                    Vandaag
                  </button>
                ) : null}
                {optional && value ? (
                  <button
                    type="button"
                    onClick={() => pick("")}
                    className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "flex-1")}
                  >
                    Wissen
                  </button>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <div className="mb-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setCursor(clamp(addMonths(cursor, -12)))}
                  aria-label="Vorig jaar"
                  className={buttonVariants({ variant: "ghost", size: "icon" })}
                >
                  <ChevronLeft />
                </button>
                <span className="font-medium tabular-nums" aria-live="polite">
                  {year}
                </span>
                <button
                  type="button"
                  onClick={() => setCursor(clamp(addMonths(cursor, 12)))}
                  aria-label="Volgend jaar"
                  className={buttonVariants({ variant: "ghost", size: "icon" })}
                >
                  <ChevronRight />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {MONTHS.map((label, i) => {
                  const m = `${year}-${String(i + 1).padStart(2, "0")}`;
                  const firstDay = `${m}-01` as DayKey;
                  const lastDay = addDays(addMonths(firstDay, 1), -1);
                  const allowed = (!min || lastDay >= min) && (!max || firstDay <= max);
                  const current = m === cursor.slice(0, 7);
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={!allowed}
                      autoFocus={current}
                      onClick={() => {
                        // Same day in the picked month (clamped: 31 jan → 28 feb).
                        setCursor(clamp(addMonths(cursor, i - (Number(cursor.slice(5, 7)) - 1))));
                        setView("days");
                      }}
                      className={cn(
                        "flex h-10 items-center justify-center rounded-xl text-sm font-medium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30",
                        current ? "bg-primary text-primary-foreground" : "bg-muted hover:bg-primary/15",
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
