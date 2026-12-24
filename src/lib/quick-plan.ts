import type { DayKey } from "./month";
import { takeDate } from "./when";

export interface QuickPlan {
  title: string;
  /** With a time it's an appointment, otherwise a task. */
  kind: "task" | "appointment";
  day: DayKey | null;
  time: string | null;
  /** Only when it's plainly money: "€180", "180 euro". */
  amount: number | null;
}

const TIME = /^(.*?\S)\s+(?:om\s+)?([01]?\d|2[0-3])(?::([0-5]\d)|\s?u(?:ur)?\s?([0-5]\d)?)$/i;
const MONEY = /^(.*?\S)\s+(?:€\s?(\d{1,7}(?:[.,]\d{1,2})?)|(\d{1,7}(?:[.,]\d{1,2})?)\s?(?:€|euro))$/i;

/**
 * One line typed as you'd say it: "Tandarts vrijdag 14:00", "Banden vervangen
 * €180 15/1", "Oma bellen morgen". Whatever comes last is taken off first, so
 * the day, the time and the price can be in any order. Null when it's empty.
 */
export function asPlan(typed: string, today: DayKey): QuickPlan | null {
  let title = typed.trim().replace(/\s+/g, " ");
  if (!title) return null;
  let day: DayKey | null = null;
  let time: string | null = null;
  let amount: number | null = null;
  for (;;) {
    const t: RegExpExecArray | null = time === null ? TIME.exec(title) : null;
    if (t) {
      time = `${t[2].padStart(2, "0")}:${t[3] ?? t[4] ?? "00"}`;
      title = t[1];
      continue;
    }
    const m: RegExpExecArray | null = amount === null ? MONEY.exec(title) : null;
    if (m && Number((m[2] ?? m[3]).replace(",", ".")) > 0) {
      amount = Number((m[2] ?? m[3]).replace(",", "."));
      title = m[1];
      continue;
    }
    const d: ReturnType<typeof takeDate> = day === null ? takeDate(title, today) : null;
    if (d) {
      day = d.day;
      title = d.rest;
      continue;
    }
    break;
  }
  return {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    kind: time ? "appointment" : "task",
    day: day ?? (time ? today : null),
    time,
    amount,
  };
}
