import { formatDay, formatEUR } from "./format";
import type { DayKey } from "./month";
import { isDone, type DayPlan, type Task } from "./plans";
import type { UpcomingItem } from "./upcoming";
import { addDays } from "./wealth-rules";

/** What the morning's reminder says — pure; lib/reminder-job.ts sends it. */

export interface ReminderSettings {
  /** 0 = on the day itself. */
  daysBefore: number;
  /** Costs below this aren't worth a notification. */
  minAmount: number;
  incomes: boolean;
  belowZero: boolean;
  /** Sunday evening's summary. */
  weekly: boolean;
  /** Today's appointments, tasks and birthdays. */
  plans: boolean;
}

export const DEFAULT_REMINDERS: ReminderSettings = {
  daysBefore: 1,
  minAmount: 0,
  incomes: false,
  belowZero: true,
  weekly: true,
  plans: true,
};

export const DAYS_BEFORE = {
  0: "Op de dag zelf",
  1: "Een dag vooraf",
  2: "Twee dagen vooraf",
  3: "Drie dagen vooraf",
  7: "Een week vooraf",
} as const;

/** What earlier reminders already covered, so nothing is said twice. */
export interface ReminderState {
  remindedThrough: DayKey | null;
  /** The day below zero that was warned about. */
  warnedFor: DayKey | null;
}

export interface Reminder {
  title: string;
  body: string;
  url: string;
}

/** How far ahead it looks for a balance below zero. */
export const WATCH_DAYS = 14;
const LINES = 4;

const weekday = new Intl.DateTimeFormat("nl-BE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const shortDay = (day: DayKey) => weekday.format(new Date(`${day}T00:00:00Z`)).replace(".", "");

function when(day: DayKey, today: DayKey): string {
  if (day === today) return "Vandaag";
  if (day === addDays(today, 1)) return "Morgen";
  if (day === addDays(today, 2)) return "Overmorgen";
  const s = shortDay(day);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * `items` is everything from today on, `balance` today's (null when no account
 * follows the budget). No reminder when there's nothing new to say; the state
 * moves on either way. A missed morning is made up for the next one.
 */
export function buildReminder({
  items,
  balance,
  account,
  settings,
  state,
  today,
}: {
  items: UpcomingItem[];
  balance: number | null;
  account: string | null;
  settings: ReminderSettings;
  state: ReminderState;
  today: DayKey;
}): { reminder: Reminder | null; state: ReminderState } {
  const to = addDays(today, settings.daysBefore);
  // The first time, today's are known already, unless that's the day you chose.
  const next = addDays(state.remindedThrough ?? (settings.daysBefore === 0 ? addDays(today, -1) : today), 1);
  const from = next > today ? next : today;
  const due = items.filter(
    (i) =>
      // Tasks and presents are in the day's own message.
      i.kind !== "plan" &&
      i.day >= from &&
      i.day <= to &&
      (i.amount < 0 ? -i.amount >= settings.minAmount : i.amount > 0 && settings.incomes),
  );
  const below = settings.belowZero && balance !== null && balance >= 0 ? firstBelowZero(items, balance, today) : null;
  // Said once, unless it turns out to come sooner.
  const warn = below !== null && (state.warnedFor === null || state.warnedFor < today || below.day < state.warnedFor);

  const lines: string[] = [];
  let title = "";
  if (warn) {
    title = `Onder nul op ${formatDay(below.day, today)}`;
    lines.push(`${account ?? "Je rekening"} komt dan op ${formatEUR(below.balance)}.`);
  }
  if (due.length > 0) {
    const costs = due.filter((i) => i.amount < 0);
    const main = costs.length > 0 ? costs : due;
    const total = formatEUR(Math.abs(main.reduce((t, i) => t + i.amount, 0)));
    const verb = costs.length > 0 ? "af" : "binnen";
    const oneDay = main.every((i) => i.day === main[0].day);
    const moment = oneDay ? when(main[0].day, today) : "Binnenkort";
    const headline =
      main.length === 1
        ? `${moment}: ${main[0].name}, ${total}`
        : `${moment} ${costs.length > 0 ? "gaat er" : "komt er"} ${total} ${verb}`;
    if (title) lines.push(headline);
    else title = headline;

    if (due.length > 1) {
      const several = !due.every((i) => i.day === due[0].day);
      const shown = due.length > LINES ? due.slice(0, LINES - 1) : due;
      for (const i of shown) {
        lines.push(`${several ? `${shortDay(i.day)}: ` : ""}${i.name} ${i.amount > 0 ? "+" : ""}${formatEUR(i.amount > 0 ? i.amount : -i.amount)}`);
      }
      if (due.length > shown.length) lines.push(`en nog ${due.length - shown.length} andere`);
    } else if (!warn) {
      lines.push(main[0].amount < 0 ? "Dit bedrag gaat van je rekening." : "Dit bedrag komt op je rekening.");
    }
  }

  return {
    reminder: title
      ? { title, body: lines.join("\n"), url: `/agenda?dag=${warn ? below.day : due[0].day}` }
      : null,
    state: {
      remindedThrough: state.remindedThrough && state.remindedThrough > to ? state.remindedThrough : to,
      warnedFor: warn ? below.day : below === null && balance !== null && balance >= 0 ? null : state.warnedFor,
    },
  };
}

/** How long before a birthday it's mentioned, to find a present. */
export const BIRTHDAY_AHEAD = 7;

/**
 * What the day holds: `day` is today's plans, `late` the open tasks from
 * before, `soon` the birthdays a week away. Null on an empty day.
 */
export function buildDay({ day, late, soon }: { day: DayPlan[]; late: Task[]; soon: DayPlan[] }): Reminder | null {
  const lines = day.flatMap((p) => {
    if (p.kind === "birthday") return [p.age ? `${p.birthday.name} wordt ${p.age}` : `${p.birthday.name} is jarig`];
    if (p.kind === "task") return isDone(p.task) ? [] : [p.task.title];
    const { title, time, place } = p.appointment;
    return [`${time ? `${time} ` : ""}${title}${place ? `, ${place}` : ""}`];
  });
  if (late.length > 0) lines.push(late.length === 1 ? `Nog te doen: ${late[0].title}` : `Nog ${late.length} taken van eerder`);
  for (const p of soon) if (p.kind === "birthday") lines.push(`Over een week is ${p.birthday.name} jarig`);
  if (lines.length === 0) return null;
  const shown = lines.length > LINES + 1 ? lines.slice(0, LINES) : lines;
  const rest = lines.length - shown.length;
  return {
    title: lines.length === 1 ? `Vandaag: ${lines[0]}` : `Vandaag staan er ${lines.length} dingen op je planning`,
    body: lines.length === 1 ? "Tik om je dag te bekijken." : [...shown, ...(rest > 0 ? [`en nog ${rest} andere`] : [])].join("\n"),
    url: "/",
  };
}

/** The first day that ends below zero within the watched days. */
function firstBelowZero(items: UpcomingItem[], start: number, today: DayKey) {
  const last = addDays(today, WATCH_DAYS);
  let cents = Math.round(start * 100);
  const ahead = items.filter((i) => i.counts && i.day > today && i.day <= last);
  for (let n = 0; n < ahead.length; n++) {
    cents += Math.round(ahead[n].amount * 100);
    if (ahead[n + 1]?.day !== ahead[n].day && cents < 0) return { day: ahead[n].day, balance: cents / 100 };
  }
  return null;
}
