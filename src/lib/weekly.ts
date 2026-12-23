import { weekStart } from "./agenda";
import type { BudgetProgress } from "./budgets";
import { formatEUR } from "./format";
import type { DayKey } from "./month";
import { quickAddKey } from "./quick-adds";
import type { Reminder } from "./reminders";
import type { UpcomingItem } from "./upcoming";
import { addDays } from "./wealth-rules";

/** What Sunday evening's summary says: pure; lib/weekly-job.ts sends it. */

/** How many weeks before this one make a usual week. */
export const USUAL_WEEKS = 8;
/** Fewer weeks than this say nothing about what's usual. */
const ENOUGH = 3;

const whole = new Intl.NumberFormat("nl-BE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

/**
 * `costs` are the one-time costs by category, this week's and those of the
 * weeks before; `ahead` is everything after today. Null when nothing was spent
 * and nothing is coming.
 */
export function buildWeekly({
  costs,
  ahead,
  budgets,
  today,
}: {
  costs: { day: DayKey; name: string; amount: number }[];
  ahead: UpcomingItem[];
  budgets: BudgetProgress[];
  today: DayKey;
}): Reminder | null {
  const monday = weekStart(today);
  const mine = costs.filter((c) => c.day >= monday && c.day <= today);
  const spent = sum(mine);
  const lines: string[] = [];

  if (spent > 0) {
    const usual = usualWeek(costs, monday);
    if (usual !== null) {
      const more = spent - usual;
      lines.push(
        Math.abs(more) < Math.max(usual * 0.05, 1)
          ? "Ongeveer zoveel als in een gewone week."
          : `${whole.format(Math.abs(more))} ${more > 0 ? "meer" : "minder"} dan in een gewone week.`,
      );
    }
    const byName = new Map<string, { name: string; amount: number }>();
    for (const c of mine) {
      const key = quickAddKey(c.name);
      const row = byName.get(key) ?? { name: c.name, amount: 0 };
      row.amount += c.amount;
      byName.set(key, row);
    }
    const [top] = [...byName.values()].sort((a, b) => b.amount - a.amount);
    lines.push(byName.size > 1 ? `Het meest aan ${top.name}: ${formatEUR(top.amount)}.` : `Alles aan ${top.name}.`);
  }

  const next = ahead.filter((i) => i.day > today && i.day <= addDays(today, 7));
  const out = -sum(next.filter((i) => i.amount < 0));
  const inn = sum(next.filter((i) => i.amount > 0));
  const coming = [out > 0 ? `gaat er ${formatEUR(out)} af` : "", inn > 0 ? `komt er ${formatEUR(inn)} binnen` : ""].filter(Boolean);
  if (spent <= 0 && coming.length === 0) return null;

  const over = budgets.filter((b) => b.state === "over").map((b) => b.name);
  const near = budgets.filter((b) => b.state === "near").map((b) => b.name);
  if (spent > 0 && coming.length > 0) lines.push(`Volgende week ${coming.join(" en ")}.`);
  if (over.length > 0) lines.push(`Over budget deze maand: ${list(over)}.`);
  else if (near.length > 0) lines.push(`Budget bijna op: ${list(near)}.`);

  return {
    title: spent > 0 ? `Deze week ${formatEUR(spent)} uitgegeven` : `Volgende week ${coming.join(" en ")}`,
    body: lines.join("\n") || "Deze week is er nog niets ingevuld.",
    url: `/agenda?week=${spent > 0 ? today : addDays(today, 1)}`,
  };
}

const sum = (rows: { amount: number }[]) => Math.round(rows.reduce((t, r) => t + r.amount, 0) * 100) / 100;

/** The average of the weeks before, from the first with something in it on. */
function usualWeek(costs: { day: DayKey; amount: number }[], monday: DayKey): number | null {
  const start = addDays(monday, -7 * USUAL_WEEKS);
  const before = costs.filter((c) => c.day >= start && c.day < monday);
  if (before.length === 0) return null;
  const first = weekStart(before.reduce((min, c) => (c.day < min ? c.day : min), before[0].day));
  const weeks = Math.round((Date.parse(monday) - Date.parse(first)) / 86400000 / 7);
  return weeks >= ENOUGH ? sum(before) / weeks : null;
}

function list(names: string[]): string {
  const shown = names.slice(0, 3);
  const rest = names.length - shown.length;
  return rest > 0 ? `${shown.join(", ")} en nog ${rest}` : shown.join(", ");
}
