import type { Frequency } from "./budget";
import { isDayKey, type DayKey } from "./month";
import { addDays, nextOccurrence, occurrences } from "./wealth-rules";

/** Tasks, appointments and birthdays on their days: pure. */

export const REPEATS = {
  daily: "Elke dag",
  weekly: "Elke week",
  biweekly: "Elke twee weken",
  monthly: "Elke maand",
  quarterly: "Elke drie maanden",
  yearly: "Elk jaar",
} as const satisfies Partial<Record<Frequency | "daily", string>>;
export type Repeat = keyof typeof REPEATS;
export const REPEAT_KEYS = Object.keys(REPEATS) as [Repeat, ...Repeat[]];
const asRepeat = (v: string | null): Repeat | null => (v !== null && v in REPEATS ? (v as Repeat) : null);

export interface Task {
  id: number;
  title: string;
  note: string | null;
  dueDay: DayKey | null;
  anchorDay: DayKey | null;
  repeat: Repeat | null;
  amount: number | null;
  doneOn: DayKey | null;
  doneDue: DayKey | null;
}
export interface Appointment {
  id: number;
  title: string;
  day: DayKey;
  time: string | null;
  endTime: string | null;
  place: string | null;
  note: string | null;
  repeat: Repeat | null;
}
export interface Birthday {
  id: number;
  name: string;
  month: number;
  dayOfMonth: number;
  year: number | null;
  giftAmount: number | null;
  giftYear: number | null;
}
export interface Plans {
  tasks: Task[];
  appointments: Appointment[];
  birthdays: Birthday[];
}

/** One of them on one day. */
export type DayPlan = { key: string; day: DayKey } & (
  | { kind: "task"; task: Task }
  | { kind: "appointment"; appointment: Appointment }
  | { kind: "birthday"; birthday: Birthday; age: number | null }
);

export const toTask = <T extends Omit<Task, "amount" | "repeat"> & { amount: string | null; repeat: string | null }>(r: T): Task => ({
  id: r.id,
  title: r.title,
  note: r.note,
  dueDay: r.dueDay,
  anchorDay: r.anchorDay,
  repeat: asRepeat(r.repeat),
  amount: r.amount === null ? null : Number(r.amount),
  doneOn: r.doneOn,
  doneDue: r.doneDue,
});
export const toAppointment = <T extends Omit<Appointment, "repeat"> & { repeat: string | null }>(r: T): Appointment => ({
  id: r.id,
  title: r.title,
  day: r.day,
  time: r.time,
  endTime: r.endTime,
  place: r.place,
  note: r.note,
  repeat: asRepeat(r.repeat),
});
export const toBirthday = <T extends Omit<Birthday, "giftAmount"> & { giftAmount: string | null }>(r: T): Birthday => ({
  id: r.id,
  name: r.name,
  month: r.month,
  dayOfMonth: r.dayOfMonth,
  year: r.year,
  giftAmount: r.giftAmount === null ? null : Number(r.giftAmount),
  giftYear: r.giftYear,
});

/** A repeating one stays open: ticking it off moves it to its next day. */
export const isDone = (t: Task) => t.doneOn !== null && t.repeat === null;

/** Every time from `start` on, after `after` and up to `through`. */
export function repeatDays(start: DayKey, repeat: Repeat | null, after: DayKey, through: DayKey): DayKey[] {
  if (repeat === null) return start > after && start <= through ? [start] : [];
  if (repeat !== "daily") return occurrences(start, repeat, after, through);
  const days: DayKey[] = [];
  for (let day = start > after ? start : addDays(after, 1); day <= through; day = addDays(day, 1)) days.push(day);
  return days;
}

/** The day a task ticked off today comes back: the first one still ahead. */
export function nextDue(task: Pick<Task, "dueDay" | "anchorDay" | "repeat">, today: DayKey): DayKey | null {
  if (!task.repeat || !task.dueDay) return null;
  const after = task.dueDay > today ? task.dueDay : today;
  return task.repeat === "daily" ? addDays(after, 1) : nextOccurrence(task.anchorDay ?? task.dueDay, task.repeat, after);
}

/** The birthday's day in a year; 29 February is on the 28th in other years. */
export function birthdayIn(b: Pick<Birthday, "month" | "dayOfMonth">, year: number): DayKey {
  const day = `${year}-${String(b.month).padStart(2, "0")}-${String(b.dayOfMonth).padStart(2, "0")}`;
  return isDayKey(day) ? day : `${year}-02-28`;
}

/** The next one, today included, and the age it brings. */
export function nextBirthday(b: Birthday, today: DayKey): { day: DayKey; age: number | null } {
  const year = Number(today.slice(0, 4));
  const day = birthdayIn(b, year) >= today ? birthdayIn(b, year) : birthdayIn(b, year + 1);
  return { day, age: ageOn(b, day) };
}

const ageOn = (b: Birthday, day: DayKey) => {
  const age = b.year === null ? null : Number(day.slice(0, 4)) - b.year;
  return age !== null && age > 0 ? age : null;
};

const ORDER = { birthday: 0, appointment: 1, task: 2 } as const;
const timeOf = (p: DayPlan) => (p.kind === "appointment" ? (p.appointment.time ?? "") : "");

/** Birthdays first, then appointments by time (whole days before those), then tasks. */
export const byMoment = (a: DayPlan, b: DayPlan) =>
  a.day.localeCompare(b.day) || ORDER[a.kind] - ORDER[b.kind] || timeOf(a).localeCompare(timeOf(b));

/**
 * Everything on the days `first`..`last`. A task ticked off stands on the day
 * it was for; a repeating one from its next day on.
 */
export function plansBetween({ tasks, appointments, birthdays }: Plans, first: DayKey, last: DayKey): DayPlan[] {
  const before = addDays(first, -1);
  const plans: DayPlan[] = [];
  for (const task of tasks) {
    if (!task.dueDay) continue;
    // Its next day may be put off; after that it's back in its rhythm.
    const days = repeatDays(task.dueDay, null, before, last);
    if (task.repeat) {
      days.push(...repeatDays(task.anchorDay ?? task.dueDay, task.repeat, task.dueDay > before ? task.dueDay : before, last));
    }
    for (const day of days) plans.push({ key: `task-${task.id}-${day}`, day, kind: "task", task });
  }
  for (const appointment of appointments) {
    for (const day of repeatDays(appointment.day, appointment.repeat, before, last)) {
      plans.push({ key: `appointment-${appointment.id}-${day}`, day, kind: "appointment", appointment });
    }
  }
  for (const birthday of birthdays) {
    for (let year = Number(first.slice(0, 4)); year <= Number(last.slice(0, 4)); year++) {
      const day = birthdayIn(birthday, year);
      if (day < first || day > last || (birthday.year !== null && year < birthday.year)) continue;
      plans.push({ key: `birthday-${birthday.id}-${day}`, day, kind: "birthday", birthday, age: ageOn(birthday, day) });
    }
  }
  return plans.sort(byMoment);
}

/** What a plan is still expected to cost, as a negative amount; null when nothing. */
export function planCost(p: DayPlan): number | null {
  if (p.kind === "task") return p.task.amount && !isDone(p.task) ? -p.task.amount : null;
  if (p.kind === "birthday") {
    return p.birthday.giftAmount && p.birthday.giftYear !== Number(p.day.slice(0, 4)) ? -p.birthday.giftAmount : null;
  }
  return null;
}

export const planName = (p: DayPlan) =>
  p.kind === "task" ? p.task.title : p.kind === "appointment" ? p.appointment.title : p.birthday.name;

/** The costs still to come after `today`, for the expected balance. */
export function plannedCosts(plans: Plans, today: DayKey, through: DayKey) {
  return plansBetween(plans, addDays(today, 1), through).flatMap((p) => {
    const amount = planCost(p);
    if (amount === null) return [];
    return [{ day: p.day, name: p.kind === "birthday" ? `Cadeau ${p.birthday.name}` : planName(p), amount, plan: true as const }];
  });
}

/** Open tasks that were for an earlier day, oldest first. */
export const overdue = (tasks: Task[], today: DayKey) =>
  tasks
    .filter((t) => !isDone(t) && t.dueDay !== null && t.dueDay < today)
    .sort((a, b) => a.dueDay!.localeCompare(b.dueDay!) || a.id - b.id);

export const timeText = (a: Pick<Appointment, "time" | "endTime">) =>
  a.time ? (a.endTime ? `${a.time} tot ${a.endTime}` : a.time) : "Hele dag";
