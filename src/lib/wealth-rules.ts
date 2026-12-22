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

/** How far a deposit may land from its planned day: a weekend, a day's delay. */
const NEAR_DAYS = 4;

/**
 * The planned deposits that aren't among the real ones yet. The plan and the
 * bank seldom agree on the exact day, so one counts as done when a deposit of
 * about that amount landed near it; each real deposit covers one planned one.
 */
export function notYetDeposited<T extends { day: DayKey; amount: number }>(
  planned: T[],
  real: { day: DayKey; amount: number }[],
): T[] {
  const left = [...real];
  return planned.filter((p) => {
    const away = (r: { day: DayKey }) => Math.abs(Date.parse(r.day) - Date.parse(p.day)) / 86400000;
    const [match] = left
      .filter((r) => away(r) <= NEAR_DAYS && Math.abs(r.amount - p.amount) <= Math.max(2, p.amount * 0.02))
      .sort((a, b) => away(a) - away(b));
    if (match) left.splice(left.indexOf(match), 1);
    return !match;
  });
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
