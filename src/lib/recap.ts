/**
 * The month recap on the planner — pure, like year.ts. At the start of a month
 * it looks back at the one just finished: what was left, against the month
 * before, the biggest kind of spending, and how the budgets went.
 */

import { budgetProgress, type Budget } from "./budgets";
import type { YearMonth } from "./year";
import { topCategories, type DatedEntry } from "./stats";

/** Cookie holding the month whose recap was closed. */
export const RECAP_COOKIE = "vlot_recap_closed";

/** The recap shows on the first days of a month only (and until closed). */
export const RECAP_DAYS = 10;

export interface Recap {
  remaining: number;
  income: number;
  /** remaining − the month before's; null when there's no month before. */
  change: number | null;
  biggest: { label: string; total: number } | null;
  /** Budgets that weren't overspent, of how many (measured at today's amounts). */
  budgets: { kept: number; total: number } | null;
}

export function buildRecap(
  month: YearMonth,
  before: YearMonth | null,
  costs: DatedEntry[],
  budgets: Budget[],
): Recap {
  const [top] = topCategories(costs, 1);
  const progress = budgetProgress(budgets, costs);
  return {
    remaining: month.remaining,
    income: month.income,
    change: before ? Math.round((month.remaining - before.remaining) * 100) / 100 : null,
    biggest: top && !top.other ? { label: top.label, total: top.total } : null,
    budgets:
      progress.length > 0
        ? { kept: progress.filter((b) => b.state !== "over").length, total: progress.length }
        : null,
  };
}
