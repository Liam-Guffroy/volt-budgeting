import { quickAddKey } from "./quick-adds";

/**
 * Category budgets — pure math. A budget is a monthly amount for one name of
 * one-time costs; an entry counts toward it when its name matches after the
 * same normalisation quick-adds use ("boodschappen " = "Boodschappen").
 */

export interface Budget {
  id: number;
  name: string;
  key: string;
  amount: number;
}

export type BudgetState = "ok" | "near" | "over";

export interface BudgetProgress extends Budget {
  spent: number;
  /** amount − spent; negative when over budget. */
  remaining: number;
  /** spent / amount, uncapped (1.2 = 20% over). */
  ratio: number;
  state: BudgetState;
}

/** From this share of the budget on, the meter warns that it's nearly used up. */
const NEAR = 0.8;

export function budgetProgress(
  budgets: Budget[],
  entries: { name: string; amount: number }[],
): BudgetProgress[] {
  const spentByKey = new Map<string, number>();
  for (const e of entries) {
    const key = quickAddKey(e.name);
    spentByKey.set(key, (spentByKey.get(key) ?? 0) + e.amount);
  }

  return budgets.map((b) => {
    // Cents, so sums of decimals compare cleanly against the budget.
    const spent = Math.round((spentByKey.get(b.key) ?? 0) * 100) / 100;
    const ratio = b.amount > 0 ? spent / b.amount : 0;
    return {
      ...b,
      spent,
      remaining: Math.round((b.amount - spent) * 100) / 100,
      ratio,
      state: spent > b.amount ? "over" : ratio >= NEAR ? "near" : "ok",
    };
  });
}

/**
 * Budgets to suggest: categories without one, by what they cost on average
 * over the last `months` months, rounded up to the next five euros. Small or
 * one-off spending isn't worth a budget and is left out.
 */
export function budgetProposals(
  costs: { name: string; amount: number; months: number }[],
  budgets: { key: string }[],
  months: number,
): { name: string; amount: number }[] {
  const have = new Set(budgets.map((b) => b.key));
  const totals = new Map<string, { name: string; amount: number; months: number }>();
  for (const c of costs) {
    const key = quickAddKey(c.name);
    const row = totals.get(key) ?? { name: c.name, amount: 0, months: 0 };
    row.amount += c.amount;
    // At least this many different months had something in this category.
    row.months = Math.max(row.months, c.months);
    totals.set(key, row);
  }
  return [...totals]
    .filter(([key, t]) => !have.has(key) && t.months > 1 && t.amount / months >= 15)
    .sort((a, b) => b[1].amount - a[1].amount)
    .slice(0, 4)
    .map(([, t]) => ({ name: t.name, amount: Math.ceil(t.amount / months / 5) * 5 }));
}
