import type { DayKey } from "./month";
import { upcoming, type UpcomingInput, type UpcomingItem } from "./upcoming";
import { addDays, occurrences } from "./wealth-rules";
import type { Frequency } from "./budget";

/** Money on a calendar, past and future: a week, a month or a year — pure. */

export type AgendaEvent = Pick<UpcomingItem, "day" | "name" | "amount" | "once"> & {
  key: string;
  kind: UpcomingItem["kind"] | "goal";
};

/** How far past the last day the balance is followed, to judge a cost planned near it. */
const LOOK_AHEAD = 35;

export interface Agenda {
  events: AgendaEvent[];
  /** What the account holds at the end of each day; days it isn't known are missing. */
  balances: Record<DayKey, number>;
  /** Still to come in these days, or everything once they're all past. */
  toPay: number;
  toGet: number;
  /** Lowest end of day from today on, within these days. */
  lowest: { day: DayKey; balance: number } | null;
  /** Fixed costs and incomes without a day to put them on. */
  undated: number;
}

/**
 * `balanceOn` gives the followed account's balance up to and including today,
 * or null when it isn't known; without one there are no balances. Months gone
 * by list only what was entered: their fixed costs may have been different.
 */
export function buildAgenda(
  input: UpcomingInput,
  goals: { id: number; name: string; target: number; byDay: DayKey | null }[],
  { first, last }: { first: DayKey; last: DayKey },
  today: DayKey,
  balanceOn: ((day: DayKey) => number | null) | null,
): Agenda {
  const finished = last < today;

  const all = upcoming(input, addDays(first, -1), last);
  const listed = all.items.filter((i) => i.once || i.day.slice(0, 7) >= today.slice(0, 7));
  const events: AgendaEvent[] = [
    ...listed.map((i, n) => ({
      key: i.once ? `${i.once.type}-${i.once.id}` : `${i.kind}-${i.day}-${n}`,
      day: i.day,
      name: i.name,
      amount: i.amount,
      once: i.once,
      kind: i.kind,
    })),
    ...goals.flatMap((g) =>
      g.byDay && g.byDay >= first && g.byDay <= last
        ? [{ key: `goal-${g.id}`, day: g.byDay, name: g.name, amount: g.target, kind: "goal" as const }]
        : [],
    ),
  ];

  const balances: Record<DayKey, number> = {};
  if (balanceOn) {
    for (let day = first; day <= last && day <= today; day = addDays(day, 1)) {
      const balance = balanceOn(day);
      if (balance !== null) balances[day] = balance;
    }
    const now = balanceOn(today);
    if (now !== null && last >= today) {
      const through = addDays(last, LOOK_AHEAD);
      const ahead = upcoming(input, today, through).items.filter((i) => i.counts);
      let cents = Math.round(now * 100);
      let n = 0;
      for (let day = addDays(today, 1); day <= through; day = addDays(day, 1)) {
        for (; n < ahead.length && ahead[n].day <= day; n++) cents += Math.round(ahead[n].amount * 100);
        if (day >= first) balances[day] = cents / 100;
      }
    }
  }

  const open = listed.filter((i) => finished || i.day > today);
  let lowest: Agenda["lowest"] = null;
  for (let day = first > today ? first : today; day <= last; day = addDays(day, 1)) {
    const balance = balances[day];
    if (balance !== undefined && (!lowest || balance < lowest.balance)) lowest = { day, balance };
  }
  return {
    events,
    balances,
    toPay: open.reduce((t, i) => t + Math.min(i.amount, 0), 0),
    toGet: open.reduce((t, i) => t + Math.max(i.amount, 0), 0),
    lowest,
    undated: finished ? 0 : all.undated,
  };
}

/** What a day adds or takes, goals aside: those are only aimed for. Null when nothing moves. */
export function dayTotal(events: Pick<AgendaEvent, "amount" | "kind">[]): number | null {
  const money = events.filter((e) => e.kind !== "goal");
  return money.length > 0 ? money.reduce((t, e) => t + Math.round(e.amount * 100), 0) / 100 : null;
}

/** The Monday of the week a day is in. */
export function weekStart(day: DayKey): DayKey {
  return addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
}

/** The week's number: the week with the year's first Thursday is week 1. */
export function weekNumber(monday: DayKey): number {
  const thursday = addDays(monday, 3);
  return Math.floor((Date.parse(thursday) - Date.parse(`${thursday.slice(0, 4)}-01-01`)) / 86400000 / 7) + 1;
}

export const REPEATS = {
  once: "Eén keer",
  weekly: "Elke week",
  biweekly: "Elke twee weken",
  monthly: "Elke maand",
  quarterly: "Elke drie maanden",
} as const satisfies Partial<Record<Frequency | "once", string>>;
export type Repeat = keyof typeof REPEATS;
export const MOST_TIMES = 36;

/** The days a planned entry falls on: `times` of them, starting on `day`. */
export function plannedDays(day: DayKey, repeat: Repeat, times: number): DayKey[] {
  if (repeat === "once") return [day];
  const n = Math.min(Math.max(Math.floor(times) || 1, 1), MOST_TIMES);
  // Three years of quarters is the longest this gets, 36 of them nine.
  return occurrences(day, repeat, addDays(day, -1), addDays(day, 3400)).slice(0, n);
}

/** The lowest balance from the first of these days on, with them booked too. */
export function lowestWith(
  balances: Record<DayKey, number>,
  days: DayKey[],
  amount: number,
  today: DayKey,
): { day: DayKey; balance: number } | null {
  let lowest: { day: DayKey; balance: number } | null = null;
  for (const day of Object.keys(balances).sort()) {
    if (day < today || day < days[0]) continue;
    const balance = Math.round((balances[day] + amount * days.filter((d) => d <= day).length) * 100) / 100;
    if (!lowest || balance < lowest.balance) lowest = { day, balance };
  }
  return lowest;
}
