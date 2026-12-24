import type { Frequency } from "./budget";
import type { DayKey } from "./month";
import { monthlyDays, needsDueDate, occurrences, replacedBy } from "./wealth-rules";

/** What goes off and comes in over the next weeks — pure date math. */

export interface UpcomingItem {
  day: DayKey;
  name: string;
  /** Negative for a cost. */
  amount: number;
  /** Whether it changes the balance of the account that follows the budget. */
  counts: boolean;
  /** Where it comes from; "once" is an entry of its own, "move" a transfer, "plan" a task or a present. */
  kind: "income" | "fixed" | "move" | "once" | "plan";
  /** The entry itself, to change it. */
  once?: OnceRef;
}

export interface OnceRef {
  type: "expense" | "income";
  id: number;
}

export interface UpcomingInput {
  costs: {
    id: number;
    name: string;
    amount: number;
    frequency: Frequency;
    payDay: number | null;
    nextDue: DayKey | null;
  }[];
  incomes: { name: string; amount: number; payDay: number | null }[];
  /** One-time entries, costs negative; only the ones still to come are used. */
  dated: { day: DayKey; name: string; amount: number; once?: OnceRef; plan?: true }[];
  rules: {
    name: string;
    expenseId: number | null;
    fromAccountId: number | null;
    toAccountId: number | null;
    amount: number;
    frequency: Frequency;
    startDay: DayKey;
  }[];
  /**
   * The account that follows the budget. It books costs and incomes without a
   * day of their own on a default one, so they're expected then here too.
   */
  linked: {
    id: number;
    linkedFrom: DayKey;
    incomeDay: number | null;
    costsDay: number | null;
  } | null;
}

/**
 * Everything after `today` up to `through`, soonest first, incomes before
 * costs on the same day. `undated` counts what has no day to expect it on.
 */
export function upcoming(
  { costs, incomes, dated, rules, linked }: UpcomingInput,
  today: DayKey,
  through: DayKey,
): { items: UpcomingItem[]; undated: number } {
  const items: UpcomingItem[] = [];
  let undated = 0;

  for (const income of incomes) {
    const payDay = income.payDay ?? (linked ? (linked.incomeDay ?? 1) : null);
    if (income.amount <= 0) continue;
    if (!payDay) {
      undated++;
      continue;
    }
    for (const day of monthlyDays(payDay, today, through)) {
      items.push({ day, name: income.name, amount: income.amount, counts: true, kind: "income" });
    }
  }

  for (const cost of costs) {
    const own = rules.find((r) => r.expenseId === cost.id);
    if (own) {
      for (const day of occurrences(own.startDay, cost.frequency, today, through)) {
        items.push({
          day,
          name: cost.name,
          amount: -cost.amount,
          counts: own.fromAccountId === linked?.id,
          kind: "fixed",
        });
      }
    }
    const days = costDays(cost, linked, today, through);
    if (!days) {
      if (!own) undated++;
      continue;
    }
    for (const day of days) {
      if (own && replacedBy(day, cost.frequency, own.startDay)) continue;
      items.push({ day, name: cost.name, amount: -cost.amount, counts: true, kind: "fixed" });
    }
  }

  // Transfers of their own: only what they do to the account that's followed.
  for (const rule of rules) {
    if (rule.expenseId || !linked) continue;
    const sign = rule.fromAccountId === linked.id ? -1 : rule.toAccountId === linked.id ? 1 : 0;
    if (sign === 0) continue;
    for (const day of occurrences(rule.startDay, rule.frequency, today, through)) {
      items.push({ day, name: rule.name, amount: sign * rule.amount, counts: true, kind: "move" });
    }
  }

  for (const entry of dated) {
    const { day, name, amount, once, plan } = entry;
    if (day > today && day <= through) items.push({ day, name, amount, counts: true, kind: plan ? "plan" : "once", once });
  }

  items.sort((a, b) => a.day.localeCompare(b.day) || b.amount - a.amount);
  return { items, undated };
}

/** The days a cost goes off, or null when that isn't known. */
function costDays(
  cost: UpcomingInput["costs"][number],
  linked: UpcomingInput["linked"],
  today: DayKey,
  through: DayKey,
): DayKey[] | null {
  if (needsDueDate(cost)) return null;
  if (cost.frequency === "monthly") {
    const payDay = cost.payDay ?? (linked ? (linked.costsDay ?? 1) : null);
    return payDay ? monthlyDays(payDay, today, through) : null;
  }
  const start = cost.nextDue ?? linked?.linkedFrom;
  return start ? occurrences(start, cost.frequency, today, through) : null;
}

/** The balance after each item, and the lowest point on the way. */
export function runBalance(items: UpcomingItem[], start: number) {
  let balance = start;
  let lowest: { day: DayKey; balance: number } | null = null;
  const after = items.map((item, i) => {
    if (item.counts) balance = Math.round((balance + item.amount) * 100) / 100;
    // Judged at the end of a day: the order within one isn't known.
    const endOfDay = items[i + 1]?.day !== item.day;
    if (endOfDay && balance < (lowest?.balance ?? start)) lowest = { day: item.day, balance };
    return balance;
  });
  return { after, end: balance, lowest: lowest as { day: DayKey; balance: number } | null };
}
