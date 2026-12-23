import type { DayKey } from "./month";
import { addDays } from "./wealth-rules";

/** How much each day cost, as a colour and per weekday: pure. */

export type DayTotals = Record<DayKey, number>;
/** 0 = nothing spent, 4 = among a year's most expensive days. */
export type Level = 0 | 1 | 2 | 3 | 4;

/**
 * A level per day that cost something. The days are split in four equal groups
 * from cheap to dear, so one very big day doesn't make all others look alike.
 */
export function spendingLevels(totals: DayTotals): Record<DayKey, Level> {
  const sorted = Object.values(totals)
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  const levels: Record<DayKey, Level> = {};
  for (const [day, v] of Object.entries(totals)) {
    if (v <= 0) continue;
    // Days that cost the same get the same colour.
    const share = (sorted.lastIndexOf(v) + 1) / sorted.length;
    levels[day] = Math.min(4, Math.max(1, Math.ceil(share * 4))) as Level;
  }
  return levels;
}

/**
 * What a Monday, Tuesday, ... costs on average between two days, those on which
 * nothing was spent included. Monday first.
 */
export function weekdayAverages(totals: DayTotals, first: DayKey, last: DayKey): number[] {
  const sum = Array<number>(7).fill(0);
  const count = Array<number>(7).fill(0);
  for (let day = first; day <= last; day = addDays(day, 1)) {
    const i = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
    sum[i] += totals[day] ?? 0;
    count[i]++;
  }
  return sum.map((s, i) => (count[i] > 0 ? Math.round((s / count[i]) * 100) / 100 : 0));
}

/** The background for a level; none for a day without costs. Soft where text stands on it. */
export function heat(level: Level | undefined, soft = false): string | undefined {
  if (!level) return undefined;
  const share = (soft ? [0, 8, 17, 28, 42] : [0, 14, 30, 52, 80])[level];
  return `color-mix(in oklab, var(--color-chart-2) ${share}%, var(--color-card))`;
}
