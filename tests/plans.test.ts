import assert from "node:assert/strict";
import test from "node:test";
import { utcStamp, buildCalendar } from "../src/lib/ical";
import {
  nextBirthday, nextDue, overdue, planCost, plannedCosts, plansBetween,
  type Appointment, type Birthday, type Plans, type Task,
} from "../src/lib/plans";
import { asPlan } from "../src/lib/quick-plan";
import { buildDay, buildReminder, DEFAULT_REMINDERS } from "../src/lib/reminders";

const today = "2026-12-24"; // a Thursday
const task = (o: Partial<Task> = {}): Task => ({
  id: 1, title: "Taak", note: null, dueDay: today, anchorDay: o.dueDay ?? today, repeat: null, amount: null, doneOn: null, doneDue: null, ...o,
});
const visit = (o: Partial<Appointment> = {}): Appointment => ({
  id: 1, title: "Tandarts", day: today, time: "14:00", endTime: null, place: null, note: null, repeat: null, ...o,
});
const born = (o: Partial<Birthday> = {}): Birthday => ({
  id: 1, name: "Sofie", month: 1, dayOfMonth: 3, year: 1996, giftAmount: null, giftYear: null, ...o,
});
const plans = (o: Partial<Plans>): Plans => ({ tasks: [], appointments: [], birthdays: [], ...o });
const days = (p: Plans, first: string, last: string) => plansBetween(p, first, last).map((x) => x.day);

test("a line is a task or an appointment, in any order", () => {
  const at = (s: string) => asPlan(s, today);
  assert.deepEqual(at("tandarts vrijdag 14:00"), { title: "Tandarts", kind: "appointment", day: "2026-12-25", time: "14:00", amount: null });
  assert.deepEqual(at("tandarts om 9u30 morgen"), { title: "Tandarts", kind: "appointment", day: "2026-12-25", time: "09:30", amount: null });
  assert.deepEqual(at("kapper 14u"), { title: "Kapper", kind: "appointment", day: today, time: "14:00", amount: null });
  assert.deepEqual(at("banden vervangen €180 15/1"), { title: "Banden vervangen", kind: "task", day: "2027-01-15", time: null, amount: 180 });
  assert.deepEqual(at("banden 12,50 euro"), { title: "Banden", kind: "task", day: null, time: null, amount: 12.5 });
  assert.deepEqual(at("Oma bellen"), { title: "Oma bellen", kind: "task", day: null, time: null, amount: null });
  assert.equal(at("kapper op vrijdag om 10:15")?.title, "Kapper");
  assert.equal(at("iphone 15")?.title, "Iphone 15");
  assert.equal(at("bel 25:00")?.time, null);
  assert.equal(at("morgen")?.title, "Morgen");
  assert.equal(at("   "), null);
});

test("a monthly task keeps the 31st and never comes back in the past", () => {
  assert.equal(nextDue(task({ dueDay: "2026-02-28", anchorDay: "2026-01-31", repeat: "monthly" }), "2026-02-28"), "2026-03-31");
  assert.equal(nextDue(task({ dueDay: "2026-10-05", repeat: "monthly" }), today), "2027-01-05");
  assert.equal(nextDue(task({ dueDay: today, repeat: "daily" }), today), "2026-12-25");
  // Done a day early: not again tomorrow.
  assert.equal(nextDue(task({ dueDay: "2026-12-25", repeat: "weekly" }), today), "2027-01-01");
  assert.equal(nextDue(task(), today), null);
});

test("a repeating task that was put off returns to its rhythm", () => {
  const t = task({ dueDay: "2026-12-26", anchorDay: "2026-12-17", repeat: "weekly" });
  assert.deepEqual(days(plans({ tasks: [t] }), today, "2027-01-08"), ["2026-12-26", "2026-12-31", "2027-01-07"]);
  assert.deepEqual(days(plans({ tasks: [t] }), "2026-12-30", "2027-01-08"), ["2026-12-31", "2027-01-07"]);
});

test("daily and yearly plans", () => {
  assert.deepEqual(days(plans({ tasks: [task({ repeat: "daily" })] }), "2026-12-20", "2026-12-26"), [today, "2026-12-25", "2026-12-26"]);
  assert.deepEqual(days(plans({ appointments: [visit({ day: "2024-02-29", repeat: "yearly" })] }), "2026-01-01", "2028-12-31"), ["2026-02-28", "2027-02-28", "2028-02-29"]);
});

test("a day is in order: birthdays, whole days, times, tasks", () => {
  const p = plans({
    tasks: [task()],
    appointments: [visit({ id: 1, time: "14:00" }), visit({ id: 2, time: null }), visit({ id: 3, time: "09:00" })],
    birthdays: [born({ month: 12, dayOfMonth: 24 })],
  });
  assert.deepEqual(plansBetween(p, today, today).map((x) => x.key.split("-").slice(0, 2).join()), ["birthday,1", "appointment,2", "appointment,3", "appointment,1", "task,1"]);
});

test("birthdays over the year's end, on 29 February and without a year", () => {
  assert.deepEqual(nextBirthday(born(), today), { day: "2027-01-03", age: 31 });
  assert.deepEqual(nextBirthday(born({ month: 12, dayOfMonth: 24 }), today), { day: today, age: 30 });
  assert.deepEqual(nextBirthday(born({ month: 2, dayOfMonth: 29, year: null }), today), { day: "2027-02-28", age: null });
  assert.deepEqual(days(plans({ birthdays: [born()] }), "2026-12-01", "2027-01-31"), ["2027-01-03"]);
});

test("costs are expected until they're paid", () => {
  const p = plans({
    tasks: [task({ id: 1, dueDay: "2026-12-28", amount: 180 }), task({ id: 2, dueDay: "2026-12-28", amount: 5, doneOn: today }), task({ id: 3, amount: 9 })],
    birthdays: [born({ giftAmount: 50 }), born({ id: 2, giftAmount: 20, giftYear: 2027 })],
  });
  assert.deepEqual(plannedCosts(p, today, "2027-01-10").map((c) => [c.day, c.name, c.amount]), [["2026-12-28", "Taak", -180], ["2027-01-03", "Cadeau Sofie", -50]]);
  assert.equal(planCost(plansBetween(plans({ appointments: [visit()] }), today, today)[0]), null);
});

test("late tasks, oldest first, without the done ones", () => {
  const all = [task({ id: 1, dueDay: "2026-12-20" }), task({ id: 2, dueDay: "2026-12-10" }), task({ id: 3, dueDay: "2026-12-01", doneOn: today }), task({ id: 4 }), task({ id: 5, dueDay: null })];
  assert.deepEqual(overdue(all, today).map((t) => t.id), [2, 1]);
});

test("the morning message", () => {
  const on = (p: Plans) => plansBetween(p, today, today);
  assert.equal(buildDay({ day: [], late: [], soon: [] }), null);
  assert.equal(buildDay({ day: on(plans({ tasks: [task({ doneOn: today })] })), late: [], soon: [] }), null);
  assert.equal(buildDay({ day: on(plans({ appointments: [visit({ place: "Gent" })] })), late: [], soon: [] })?.title, "Vandaag: 14:00 Tandarts, Gent");
  const many = buildDay({
    day: on(plans({ tasks: [1, 2, 3, 4, 5].map((id) => task({ id, title: `T${id}` })) })),
    late: [task(), task({ id: 9 })],
    soon: plansBetween(plans({ birthdays: [born()] }), "2027-01-03", "2027-01-03"),
  });
  assert.equal(many?.title, "Vandaag staan er 7 dingen op je planning");
  assert.equal(many?.body, "T1\nT2\nT3\nT4\nen nog 3 andere");
});

test("a task's price isn't announced as a payment, but can take you below zero", () => {
  const { reminder } = buildReminder({
    items: [{ day: "2026-12-25", name: "Banden", amount: -180, counts: true, kind: "plan" }],
    balance: 100, account: "Zicht", settings: DEFAULT_REMINDERS, state: { remindedThrough: today, warnedFor: null }, today,
  });
  assert.match(reminder!.title, /^Onder nul op/);
  assert.doesNotMatch(reminder!.body, /Banden/);
});

test("times go to calendars in UTC, in winter and summer", () => {
  assert.equal(utcStamp("2026-12-24", "14:00"), "20261224T130000Z");
  assert.equal(utcStamp("2026-07-01", "00:30"), "20260630T223000Z");
  assert.equal(utcStamp("2026-03-29", "12:00"), "20260329T100000Z");
  assert.equal(utcStamp("2026-10-25", "12:00"), "20261025T110000Z");
});

test("plans in the calendar link", () => {
  const p = plansBetween(
    plans({ tasks: [task({ amount: 180 }), task({ id: 2, title: "Klaar", doneOn: today })], appointments: [visit({ place: "Gent, Korenmarkt", time: "23:30" })], birthdays: [born({ month: 12, dayOfMonth: 24 })] }),
    today, today,
  );
  const make = (amounts: boolean) => buildCalendar([], { amounts, site: "https://volt.test", now: new Date(0), plans: p }).replace(/\u00a0/g, " ");
  assert.match(make(true), /DTSTART:20261224T223000Z\r\nDTEND:20261224T225900Z\r\nSUMMARY:Tandarts\r\n/);
  assert.match(make(true), /LOCATION:Gent\\, Korenmarkt/);
  assert.match(make(true), /SUMMARY:Sofie jarig \(30\)/);
  assert.match(make(true), /SUMMARY:Taak € 180\\,00/);
  assert.match(make(false), /SUMMARY:Taak\r\n/);
  assert.doesNotMatch(make(true), /Klaar/);
});
