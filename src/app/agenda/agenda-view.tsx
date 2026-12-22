"use client";

import Link from "next/link";
import { useOptimistic, useRef, useState, useTransition } from "react";
import { Card } from "@/components/ui/card";
import type { AgendaEvent } from "@/lib/agenda";
import { formatDay, formatEUR } from "@/lib/format";
import { daysIn, type DayKey, type MonthKey } from "@/lib/month";
import { cn } from "@/lib/utils";
import { addDays } from "@/lib/wealth-rules";
import { showToast } from "../toaster";
import { moveEntry } from "./actions";
import { DayEvent } from "./day-event";
import { PlanForm } from "./plan-form";

const WEEKDAYS = ["ma", "di", "wo", "do", "vr", "za", "zo"];
const whole = new Intl.NumberFormat("nl-BE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const longDay = new Intl.DateTimeFormat("nl-BE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** What is what: every kind has its colour, and its name in the day's list. */
export const KINDS = {
  income: { label: "Vast inkomen", color: "var(--color-chart-4)" },
  fixed: { label: "Vaste kost", color: "var(--color-chart-1)" },
  once: { label: "Eenmalig", color: "var(--color-chart-2)" },
  move: { label: "Overschrijving", color: "var(--color-chart-3)" },
  goal: { label: "Spaardoel", color: "var(--color-chart-5)" },
} as const;

/** How many entries fit in a day before "+2". */
const CHIPS = 3;

/**
 * The month as a calendar with the chosen day beside it. Tap a day to see and
 * plan it; with a mouse, something you entered yourself can be dragged to
 * another day (its date field does the same). Arrow keys walk over the days.
 */
export function AgendaView({
  month,
  today,
  events: saved,
  balances,
  account,
  initialDay,
}: {
  month: MonthKey;
  today: DayKey;
  events: AgendaEvent[];
  balances: Record<DayKey, number>;
  /** The account the balances are of. */
  account: string | null;
  initialDay: DayKey;
}) {
  const [picked, setPicked] = useState(initialDay);
  const [, start] = useTransition();
  const [events, moveNow] = useOptimistic(saved, (all, move: { key: string; day: DayKey }) =>
    all.map((e) => (e.key === move.key ? { ...e, day: move.day } : e)),
  );
  const grid = useRef<HTMLOListElement>(null);

  const byDay = new Map<DayKey, AgendaEvent[]>();
  for (const e of events) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
  const count = daysIn(month);
  const days = Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  // Monday first: getUTCDay() counts from Sunday.
  const lead = (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7;
  const used = new Set(events.map((e) => e.kind));

  function move(event: AgendaEvent, to: DayKey, back = false) {
    if (!event.once || event.day === to) return;
    const once = event.once;
    const from = event.day;
    start(async () => {
      moveNow({ key: event.key, day: to });
      const ok = await moveEntry({ ...once, day: to }).catch(() => false);
      if (!ok) return showToast({ tone: "danger", message: `“${event.name}” kon niet verplaatst worden.` });
      setPicked(to);
      if (back) return;
      showToast({
        tone: "success",
        message: `“${event.name}” staat nu op ${formatDay(to, today)}`,
        action: { label: "Ongedaan maken", run: () => move({ ...event, day: to }, from, true) },
      });
    });
  }

  /** Drag with a mouse: a copy follows the pointer, the day under it lights up. */
  function grab(e: React.PointerEvent<HTMLElement>, event: AgendaEvent) {
    if (!event.once || e.pointerType !== "mouse" || e.button !== 0) return;
    const chip = e.currentTarget;
    const box = chip.getBoundingClientRect();
    const [x, y] = [e.clientX, e.clientY];
    let copy: HTMLElement | null = null;
    let over: HTMLElement | null = null;

    const onMove = (m: PointerEvent) => {
      if (!copy) {
        if (Math.hypot(m.clientX - x, m.clientY - y) < 6) return;
        copy = chip.cloneNode(true) as HTMLElement;
        copy.setAttribute("aria-hidden", "true");
        copy.style.cssText += `;position:fixed;left:${box.left}px;top:${box.top}px;width:${box.width}px;z-index:50;pointer-events:none;box-shadow:0 10px 24px -8px rgb(0 0 0/.4);scale:1.06`;
        document.body.append(copy);
        chip.style.opacity = "0.35";
        document.documentElement.dataset.dragging = "";
      }
      m.preventDefault();
      copy.style.transform = `translate(${m.clientX - x}px, ${m.clientY - y}px)`;
      const day = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>("[data-day]") ?? null;
      if (day !== over) {
        delete over?.dataset.dropOver;
        if (day) day.dataset.dropOver = "";
        over = day;
      }
    };
    const stop = (drop: boolean) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      if (!copy) return;
      copy.remove();
      chip.style.opacity = "";
      delete document.documentElement.dataset.dragging;
      delete over?.dataset.dropOver;
      if (drop && over?.dataset.day) move(event, over.dataset.day);
    };
    const onUp = () => stop(true);
    const onCancel = () => stop(false);
    const onKey = (k: KeyboardEvent) => {
      if (k.key === "Escape") stop(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    const to = addDays(picked, step);
    if (!days.includes(to)) return;
    setPicked(to);
    grid.current?.querySelector<HTMLElement>(`[data-day="${to}"]`)?.focus();
  }

  const chosen = byDay.get(picked) ?? [];
  const title = longDay.format(new Date(`${picked}T00:00:00Z`));
  const balance = balances[picked];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Card className="p-2 sm:p-4">
        <div aria-hidden className="mb-1 grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
          {WEEKDAYS.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <ol ref={grid} onKeyDown={onKeyDown} className="grid grid-cols-7 gap-1">
          {days.map((day, i) => {
            const list = byDay.get(day) ?? [];
            const left = balances[day];
            const short = left !== undefined && left < 0;
            return (
              <li key={day} className="min-w-0" style={i === 0 ? { gridColumnStart: lead + 1 } : undefined}>
                <button
                  type="button"
                  data-day={day}
                  data-drop-target
                  tabIndex={day === picked ? 0 : -1}
                  aria-pressed={day === picked}
                  aria-current={day === today ? "date" : undefined}
                  aria-label={[
                    formatDay(day, today),
                    list.length > 0 ? `${list.length} ${list.length === 1 ? "post" : "posten"}` : "niets gepland",
                    left !== undefined ? `saldo ${formatEUR(left)}` : "",
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  onClick={() => setPicked(day)}
                  className={cn(
                    "flex h-14 w-full flex-col rounded-xl p-1 text-left text-xs hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-28 sm:p-1.5",
                    day < today && "text-muted-foreground",
                    day === picked && "bg-muted ring-2 ring-inset ring-primary",
                  )}
                >
                  <span className="flex w-full items-center justify-between gap-1">
                    <span
                      className={cn(
                        "tabular-nums",
                        day === today &&
                          "-m-0.5 flex size-5 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground",
                      )}
                    >
                      {i + 1}
                    </span>
                    {left !== undefined ? (
                      <span
                        className={cn(
                          "hidden truncate text-[11px] tabular-nums sm:inline",
                          short ? "font-medium text-[var(--color-negative)]" : "text-muted-foreground",
                        )}
                      >
                        {whole.format(left)}
                      </span>
                    ) : null}
                  </span>

                  {/* From sm: names. On a phone: a dot each, red below zero. */}
                  <span className="mt-1 hidden w-full space-y-0.5 sm:block">
                    {list.slice(0, list.length > CHIPS ? CHIPS - 1 : CHIPS).map((e) => (
                      <span
                        key={e.key}
                        title={`${e.name}, ${formatEUR(e.amount)}`}
                        onPointerDown={(p) => grab(p, e)}
                        className={cn(
                          "block truncate rounded-md px-1.5 py-0.5 text-[11px] leading-4 text-foreground",
                          e.once && "cursor-grab select-none",
                        )}
                        style={{ background: `color-mix(in oklab, ${KINDS[e.kind].color} 24%, var(--color-card))` }}
                      >
                        {e.name}
                      </span>
                    ))}
                    {list.length > CHIPS ? (
                      <span className="block px-1.5 text-[11px] text-muted-foreground">+{list.length - CHIPS + 1}</span>
                    ) : null}
                  </span>
                  <span aria-hidden className="mt-auto flex w-full flex-wrap gap-0.5 pb-0.5 sm:hidden">
                    {list.slice(0, 4).map((e) => (
                      <span key={e.key} className="size-1.5 rounded-full" style={{ background: KINDS[e.kind].color }} />
                    ))}
                  </span>
                  {short ? (
                    <span aria-hidden className="h-0.5 w-full rounded-full bg-[var(--color-negative)] sm:hidden" />
                  ) : null}
                </button>
              </li>
            );
          })}
        </ol>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 px-1.5 text-xs text-muted-foreground">
          {(Object.keys(KINDS) as (keyof typeof KINDS)[])
            .filter((k) => used.has(k))
            .map((k) => (
              <span key={k} className="flex items-center gap-1.5">
                <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: KINDS[k].color }} />
                {KINDS[k].label}
              </span>
            ))}
          {used.has("once") ? (
            <span className="hidden lg:pointer-fine:inline">Sleep een eenmalige post naar een andere dag om hem te verplaatsen.</span>
          ) : null}
        </div>
      </Card>

      <Card className="p-5 lg:sticky lg:top-6" aria-live="polite">
        <h2 className="font-display text-lg font-bold first-letter:uppercase">{title}</h2>
        {balance !== undefined ? (
          <p className="text-sm text-muted-foreground">
            {account} {balanceVerb(picked, today)}{" "}
            <span className={cn("font-medium tabular-nums", balance < 0 ? "text-[var(--color-negative)]" : "text-foreground")}>
              {formatEUR(balance)}
            </span>
          </p>
        ) : null}

        {chosen.length > 0 ? (
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {chosen.map((e) => (
              <DayEvent key={e.key} event={e} today={today} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            {picked < today ? "Er stond niets op deze dag." : "Nog niets op deze dag."}
          </p>
        )}

        <PlanForm key={picked} day={picked} today={today} balances={balances} />
        {picked > today ? (
          <p className="mt-4 text-xs text-muted-foreground">
            Komt het altijd terug? Maak er dan een{" "}
            <Link href="/#terugkerende-kosten" className="text-primary underline underline-offset-4">
              vaste kost
            </Link>{" "}
            van.
          </p>
        ) : null}
      </Card>
    </div>
  );
}

/** Whether the balance is what was, is or is expected. */
const balanceVerb = (day: DayKey, today: DayKey) => (day < today ? "stond op" : day === today ? "staat op" : "komt op");
