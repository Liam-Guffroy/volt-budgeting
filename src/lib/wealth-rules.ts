import { FREQUENCIES, type Frequency } from "./budget";
import type { DayKey } from "./month";
import { addMonths, periodMonths } from "./reserve";

/** Automatic movements between accounts on /vermogen — pure date math. */

export function addDays(day: DayKey, n: number): DayKey {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The k-th time something that starts on `start` happens. */
function nth(start: DayKey, frequency: Frequency, k: number): DayKey {
  if (frequency === "weekly") return addDays(start, 7 * k);
  if (frequency === "biweekly") return addDays(start, 14 * k);
  // From the original date each time, so 31 → 28 February doesn't stick.
  return addMonths(start, k * periodMonths(frequency));
}

/** Every time it happens after `after`, up to and including `through`. */
export function occurrences(
  start: DayKey,
  frequency: Frequency,
  after: DayKey,
  through: DayKey,
): DayKey[] {
  const days: DayKey[] = [];
  for (let k = 0; ; k++) {
    const day = nth(start, frequency, k);
    if (day > through) return days;
    if (day > after) days.push(day);
  }
}

/** The first time it happens after `after`. */
export function nextOccurrence(start: DayKey, frequency: Frequency, after: DayKey): DayKey {
  for (let k = 0; ; k++) {
    const day = nth(start, frequency, k);
    if (day > after) return day;
  }
}

/** The same day every month (31 = the last day), after `after` up to `through`. */
export function monthlyDays(dayOfMonth: number, after: DayKey, through: DayKey): DayKey[] {
  // A 31-day month as the origin, so the day is only clamped where needed.
  const origin = `${Number(after.slice(0, 4)) - 1}-12-${String(dayOfMonth).padStart(2, "0")}`;
  return occurrences(origin, "monthly", after, through);
}

/**
 * Whether a fixed cost's own transfer, starting on `start`, stands in for the
 * payment on `day`. Also when it starts later in the same period: a cost that
 * went off on the 1st and moves to the 21st is still only paid once that month.
 */
export const replacedBy = (day: DayKey, frequency: Frequency, start: DayKey) =>
  nth(day, frequency, 1) > start;

/** Markets are closed in the weekend: Saturday and Sunday become Monday. */
export function tradingDay(day: DayKey): DayKey {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 6 ? addDays(day, 2) : weekday === 0 ? addDays(day, 1) : day;
}

/** Bills less often than monthly only have a moment when a due date is set. */
export const needsDueDate = (e: { frequency: Frequency; nextDue: string | null }) =>
  FREQUENCIES[e.frequency].group === "reserve" && !e.nextDue;

/** How much of a BUX deposit goes to each share or fund. */
export interface SplitPart {
  assetId: string;
  name: string;
  amount: number;
}
