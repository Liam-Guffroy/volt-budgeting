import type { DayKey } from "./month";
import { addMonths, monthsBetween } from "./reserve";

/** Savings goals on /vermogen — pure math. */

export interface Goal {
  id: number;
  name: string;
  target: number;
  byDay: DayKey | null;
  accountId: number | null;
  /** Kept by hand, for a goal without an account. */
  saved: number;
}

export interface GoalProgress extends Goal {
  /** What is there for it now, never more than the target. */
  has: number;
  remaining: number;
  ratio: number;
  /** What it takes each month to make the date; null without one, or when done. */
  perMonth: number | null;
  /** The date has passed and it isn't there yet. */
  late: boolean;
  /** When it's reached if the account keeps growing as it did; null if unknown. */
  expected: DayKey | null;
}

const cents = (v: number) => Math.round(v * 100) / 100;
/** Further away than this, a prediction says nothing. */
const MAX_MONTHS = 600;

/**
 * Where each goal stands, soonest date first. Goals on the same account share
 * its balance in that order: what the first needs isn't counted for the next.
 * `growth` is how much an account gained a month lately.
 */
export function goalProgress(
  goals: Goal[],
  accounts: Map<number, { balance: number; growth: number | null }>,
  today: DayKey,
): GoalProgress[] {
  const left = new Map([...accounts].map(([id, a]) => [id, Math.max(0, a.balance)]));
  /** Still needed on an account for the goals before this one. */
  const queued = new Map<number, number>();

  return [...goals]
    .sort((a, b) => (a.byDay ?? "9999").localeCompare(b.byDay ?? "9999") || a.id - b.id)
    .map((goal) => {
      const account = goal.accountId === null ? undefined : accounts.get(goal.accountId);
      let has = Math.min(goal.saved, goal.target);
      if (goal.accountId !== null && account) {
        const available = left.get(goal.accountId) ?? 0;
        has = Math.min(available, goal.target);
        left.set(goal.accountId, available - has);
      }
      has = cents(has);
      const remaining = cents(goal.target - has);
      const done = remaining <= 0;

      let expected: DayKey | null = null;
      if (goal.accountId !== null && account) {
        const needed = (queued.get(goal.accountId) ?? 0) + remaining;
        queued.set(goal.accountId, needed);
        const growth = account.growth ?? 0;
        const months = growth > 0 ? Math.ceil(needed / growth) : Infinity;
        if (!done && months <= MAX_MONTHS) expected = addMonths(today, months);
      }

      return {
        ...goal,
        has,
        remaining,
        ratio: goal.target > 0 ? has / goal.target : 0,
        perMonth:
          done || !goal.byDay || goal.byDay <= today
            ? null
            : // Rounded up, so paying it every month really gets there.
              Math.ceil((remaining / Math.max(1, monthsBetween(today, goal.byDay))) * 100) / 100,
        late: !done && goal.byDay !== null && goal.byDay <= today,
        expected,
      };
    });
}
