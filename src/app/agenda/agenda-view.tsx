"use client";

import Link from "next/link";
import { useOptimistic, useRef, useState, useTransition } from "react";
import { calm } from "../motion/calm";
import { Card } from "@/components/ui/card";
import { dayTotal, type AgendaEvent } from "@/lib/agenda";
import { formatDay, formatEUR } from "@/lib/format";
import type { DayKey } from "@/lib/month";
import { heat, type Level } from "@/lib/spending";
import { cn } from "@/lib/utils";
import { addDays } from "@/lib/wealth-rules";
import { showToast } from "../toaster";
import { moveEntry } from "./actions";
import { DayEvent } from "./day-event";
import { HeatLegend } from "./heat-legend";
import { PlanForm } from "./plan-form";

const WEEKDAYS = ["ma", "di", "wo", "do", "vr", "za", "zo"];
const whole = new Intl.NumberFormat("nl-BE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const signed = (v: number) => (v > 0 ? "+" : "") + formatEUR(v);
/** For a day in the month: no cents from 100 euros up, so it always fits. */
const brief = (v: number) => (Math.abs(v) < 100 ? signed(v) : (v > 0 ? "+" : "") + whole.format(v));
/** For a day on a phone: no euro sign and, from one euro up, no cents. */
const tiny = (v: number) =>
  (v > 0 ? "+" : "") + v.toLocaleString("nl-BE", { maximumFractionDigits: Math.abs(v) < 1 ? 2 : 0 });
const longDay = new Intl.DateTimeFormat("nl-BE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** What is what: every kind has its colour, and its name in the day's list. All income is green. */
export const KINDS = {
  income: { label: "Vast inkomen", color: "var(--color-chart-4)" },
  fixed: { label: "Vaste kost", color: "var(--color-chart-1)" },
  extra: { label: "Eenmalig", color: "var(--color-chart-4)" },
  once: { label: "Eenmalige kost", color: "var(--color-chart-2)" },
  move: { label: "Overschrijving", color: "var(--color-chart-3)" },
  goal: { label: "Spaardoel", color: "var(--color-chart-5)" },
} as const;

export const kindOf = (e: Pick<AgendaEvent, "kind" | "once">): keyof typeof KINDS =>
  e.once?.type === "income" ? "extra" : e.kind;

/** How many entries fit in a day before "+2". */
const CHIPS = 3;

/**
 * The month as a calendar, or a week as a row per day with everything on it,
 * with the chosen day beside it. Tap a day to see and
 * plan it; with a mouse, something you entered yourself can be dragged to
 * another day (its date field does the same). Arrow keys walk over the days.
 */
export function AgendaView({
  layout,
  days,
  today,
  events: saved,
  balances,
  levels,
  account,
  initialDay,
}: {
  layout: "week" | "month";
  /** The days on screen, in order. */
  days: DayKey[];
  today: DayKey;
  events: AgendaEvent[];
  balances: Record<DayKey, number>;
  /** How dear each past day was. */
  levels: Record<DayKey, Level>;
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
  const panel = useRef<HTMLDivElement>(null);

  const byDay = new Map<DayKey, AgendaEvent[]>();
  for (const e of events) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
  // Monday first: getUTCDay() counts from Sunday.
  const lead = (new Date(`${days[0]}T00:00:00Z`).getUTCDay() + 6) % 7;
  const used = new Set(events.map(kindOf));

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

  /** On a phone the day's list sits below the calendar: bring it into view. */
  function pick(day: DayKey) {
    setPicked(day);
    const el = panel.current;
    if (el && el.getBoundingClientRect().top > window.innerHeight - 260) {
      el.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" });
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const down = layout === "week" ? 1 : 7;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -down, ArrowDown: down }[e.key];
    if (!step) return;
    e.preventDefault();
    const to = addDays(picked, step);
    if (!days.includes(to)) return;
    setPicked(to);
    grid.current?.querySelector<HTMLElement>(`[data-day="${to}"]`)?.focus();
  }

  const about = (day: DayKey, list: AgendaEvent[], total: number | null, left: number | undefined) => ({
    type: "button" as const,
    "data-day": day,
    tabIndex: day === picked ? 0 : -1,
    "aria-pressed": day === picked,
    "aria-current": day === today ? ("date" as const) : undefined,
    "aria-label": [
      formatDay(day, today),
      list.length > 0 ? `${list.length} ${list.length === 1 ? "post" : "posten"}` : "niets gepland",
      total !== null ? `totaal ${signed(total)}` : "",
      left !== undefined ? `saldo ${formatEUR(left)}` : "",
    ]
      .filter(Boolean)
      .join(", "),
    onClick: () => pick(day),
  });

  const chosen = byDay.get(picked) ?? [];
  const chosenTotal = dayTotal(chosen);
  const title = longDay.format(new Date(`${picked}T00:00:00Z`));
  const balance = balances[picked];

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Card className="p-2 sm:p-4">
        {layout === "week" ? (
          <ol ref={grid} onKeyDown={onKeyDown} className="space-y-1">
            {days.map((day) => {
              const list = byDay.get(day) ?? [];
              const left = balances[day];
              const total = dayTotal(list);
              return (
                <li key={day}>
                  <button
                    {...about(day, list, total, left)}
                    style={{ background: heat(levels[day], true) }}
                    className={cn(
                      "grid min-h-16 w-full grid-cols-[2.75rem_minmax(0,1fr)_auto] items-start gap-x-3 rounded-2xl bg-foreground/[0.065] p-2.5 text-left hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[2.75rem_minmax(0,1fr)_8rem] sm:p-3",
                      day === picked && "bg-muted ring-2 ring-inset ring-primary",
                    )}
                  >
                    <span className="flex flex-col items-center leading-tight">
                      <span className={cn("text-xs", !levels[day] && "text-muted-foreground")}>
                        {WEEKDAYS[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7]}
                      </span>
                      <span
                        className={cn(
                          "mt-0.5 flex size-8 items-center justify-center font-display text-lg font-bold tabular-nums",
                          day < today && !levels[day] && "text-muted-foreground",
                          day === today && "rounded-full bg-primary text-primary-foreground",
                        )}
                      >
                        {Number(day.slice(8))}
                      </span>
                    </span>
                    <span className={cn("min-w-0 space-y-1 self-center", list.length > 0 && "col-span-2 sm:col-span-1")}>
                      {list.map((e) => (
                        <span
                          key={e.key}
                          onPointerDown={(p) => grab(p, e)}
                          className={cn(
                            "flex items-baseline justify-between gap-3 rounded-lg px-2.5 py-1.5 text-sm text-foreground",
                            e.once && "cursor-grab select-none",
                          )}
                          style={{ background: `color-mix(in oklab, ${KINDS[kindOf(e)].color} 24%, var(--color-card))` }}
                        >
                          <span className="truncate">{e.name}</span>
                          <span className="shrink-0 font-medium tabular-nums">{formatEUR(e.amount)}</span>
                        </span>
                      ))}
                      {list.length === 0 ? <span className="text-sm text-muted-foreground">Niets</span> : null}
                    </span>
                    {total !== null || left !== undefined ? (
                      <span
                        className={cn(
                          "flex items-baseline justify-between gap-3 text-right text-xs tabular-nums sm:col-span-1 sm:col-start-3 sm:mt-0 sm:flex-col sm:items-end sm:gap-0.5 sm:self-center",
                          list.length > 0 ? "col-span-2 col-start-2 mt-1 px-2.5 sm:px-0" : "self-center",
                        )}
                      >
                        {left !== undefined ? (
                          <span
                            className={cn(
                              "sm:order-last",
                              left < 0 ? "font-medium text-[var(--color-negative)]" : !levels[day] && "text-muted-foreground",
                            )}
                          >
                            Saldo {formatEUR(left)}
                          </span>
                        ) : null}
                        {total !== null ? (
                          <span className={cn("ml-auto text-sm font-semibold", totalColor(total, levels[day]))}>{signed(total)}</span>
                        ) : null}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <>
            <div aria-hidden className="mb-1 grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
              {WEEKDAYS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <ol ref={grid} onKeyDown={onKeyDown} className="grid grid-cols-7 gap-1">
              {days.map((day, i) => {
                const list = byDay.get(day) ?? [];
                const left = balances[day];
                const total = dayTotal(list);
                const short = left !== undefined && left < 0;
                return (
                  <li key={day} className="min-w-0" style={i === 0 ? { gridColumnStart: lead + 1 } : undefined}>
                    <button
                      {...about(day, list, total, left)}
                      style={{ background: heat(levels[day], true) }}
                      className={cn(
                        "flex h-14 w-full flex-col rounded-xl bg-foreground/[0.065] p-1 text-left text-xs hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-32 sm:p-1.5",
                        day < today && !levels[day] && "text-muted-foreground",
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
                              short ? "font-medium text-[var(--color-negative)]" : levels[day] ? "text-foreground" : "text-muted-foreground",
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
                            style={{ background: `color-mix(in oklab, ${KINDS[kindOf(e)].color} 24%, var(--color-card))` }}
                          >
                            {e.name}
                          </span>
                        ))}
                        {list.length > CHIPS ? (
                          <span className={cn("block px-1.5 text-[11px]", levels[day] ? "text-foreground" : "text-muted-foreground")}>+{list.length - CHIPS + 1}</span>
                        ) : null}
                      </span>
                      {total !== null ? (
                        <span
                          className={cn(
                            "mt-auto hidden w-full truncate text-right text-xs font-semibold tabular-nums sm:block",
                            totalColor(total, levels[day]),
                          )}
                        >
                          {brief(total)}
                        </span>
                      ) : null}
                      {total !== null ? (
                        <span
                          className={cn(
                            "w-full text-[10px] font-medium leading-4 tracking-tight tabular-nums sm:hidden",
                            totalColor(total, levels[day]),
                          )}
                        >
                          {tiny(total)}
                        </span>
                      ) : null}
                      <span aria-hidden className="mt-auto flex w-full flex-wrap gap-0.5 pb-0.5 sm:hidden">
                        {list.slice(0, 4).map((e) => (
                          <span key={e.key} className="size-1.5 rounded-full" style={{ background: KINDS[kindOf(e)].color }} />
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
          </>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 px-1.5 text-xs text-muted-foreground">
          {(Object.keys(KINDS) as (keyof typeof KINDS)[])
            // Both incomes share a colour, so they share a line here.
            .filter((k) => (k === "income" ? used.has("income") || used.has("extra") : k !== "extra" && used.has(k)))
            .map((k) => (
              <span key={k} className="flex items-center gap-1.5">
                <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: KINDS[k].color }} />
                {k === "income" ? "Inkomen" : KINDS[k].label}
              </span>
            ))}
          {days.some((d) => levels[d]) ? <HeatLegend soft /> : null}
          {used.has("once") || used.has("extra") ? (
            <span className="hidden lg:pointer-fine:inline">Sleep een eenmalige post naar een andere dag om hem te verplaatsen.</span>
          ) : null}
        </div>
      </Card>

      <Card ref={panel} className="scroll-mt-24 p-5 lg:sticky lg:top-6" aria-live="polite">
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
            {chosenTotal !== null && chosen.length > 1 ? (
              <li className="flex items-baseline justify-between gap-3 py-2.5 text-sm font-semibold">
                <span>Totaal</span>
                <span className={cn("tabular-nums", totalColor(chosenTotal))}>{signed(chosenTotal)}</span>
              </li>
            ) : null}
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

/** Green for a day that adds money, unless the day has a colour of its own. */
const totalColor = (total: number, level?: Level) =>
  total > 0 && !level ? "text-[var(--color-positive)]" : "text-foreground";

/** Whether the balance is what was, is or is expected. */
const balanceVerb = (day: DayKey, today: DayKey) => (day < today ? "stond op" : day === today ? "staat op" : "komt op");
