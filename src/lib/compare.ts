import { monthlyEquivalent, type BudgetExpense } from "./budget";
import { quickAddKey } from "./quick-adds";

/** What changed between two moments — pure math. */

export interface CostChange {
  name: string;
  /** Per month; null when it didn't exist (yet, or any more). */
  before: number | null;
  after: number | null;
  /** Per month, positive when it costs more. */
  difference: number;
}

/** Fixed costs that were added, stopped or got another price, biggest first. */
export function costChanges(before: BudgetExpense[], after: BudgetExpense[]): CostChange[] {
  const totals = (list: BudgetExpense[]) => {
    const map = new Map<string, { name: string; amount: number }>();
    for (const e of list) {
      const key = quickAddKey(e.name);
      const have = map.get(key);
      map.set(key, { name: e.name, amount: (have?.amount ?? 0) + monthlyEquivalent(e) });
    }
    return map;
  };
  const old = totals(before);
  const now = totals(after);
  return [...new Set([...old.keys(), ...now.keys()])]
    .map((key) => {
      const a = old.get(key);
      const b = now.get(key);
      return {
        name: (b ?? a)!.name,
        before: a?.amount ?? null,
        after: b?.amount ?? null,
        difference: Math.round(((b?.amount ?? 0) - (a?.amount ?? 0)) * 100) / 100,
      };
    })
    .filter((c) => Math.abs(c.difference) >= 0.01)
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));
}

/** Totals per category side by side, largest difference first. */
export function categoryChanges(
  before: { name: string; amount: number }[],
  after: { name: string; amount: number }[],
): { name: string; before: number; after: number; difference: number }[] {
  const map = new Map<string, { name: string; before: number; after: number }>();
  const add = (list: typeof before, side: "before" | "after") => {
    for (const e of list) {
      const key = quickAddKey(e.name);
      const row = map.get(key) ?? { name: e.name, before: 0, after: 0 };
      row[side] += e.amount;
      map.set(key, row);
    }
  };
  add(before, "before");
  add(after, "after");
  return [...map.values()]
    .map((r) => ({ ...r, difference: Math.round((r.after - r.before) * 100) / 100 }))
    .filter((r) => r.difference !== 0)
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));
}
