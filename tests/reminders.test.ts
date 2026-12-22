import assert from "node:assert/strict";
import test from "node:test";
import { buildReminder, DEFAULT_REMINDERS, type ReminderState } from "../src/lib/reminders";
import type { UpcomingItem } from "../src/lib/upcoming";

const today = "2026-12-22";
const item = (day: string, name: string, amount: number): UpcomingItem => ({ day, name, amount, counts: true, kind: "fixed" });
const fresh: ReminderState = { remindedThrough: today, warnedFor: null };
const run = (items: UpcomingItem[], more: Partial<Parameters<typeof buildReminder>[0]> = {}) =>
  buildReminder({ items, balance: 1000, account: "Zichtrekening", settings: DEFAULT_REMINDERS, state: fresh, today, ...more });
const plain = (s?: string) => s?.replace(/\u00a0/g, " ");

test("one cost tomorrow", () => {
  const { reminder, state } = run([item("2026-12-23", "Huur", -780), item("2026-12-24", "Later", -5)]);
  assert.equal(plain(reminder?.title), "Morgen: Huur, € 780,00");
  assert.equal(reminder?.url, "/agenda?dag=2026-12-23");
  assert.equal(state.remindedThrough, "2026-12-23");
});

test("several costs are added up and listed", () => {
  const items = ["A", "B", "C", "D", "E"].map((n) => item("2026-12-23", n, -10));
  const { reminder } = run(items);
  assert.equal(plain(reminder?.title), "Morgen gaat er € 50,00 af");
  assert.equal(plain(reminder?.body), "A € 10,00\nB € 10,00\nC € 10,00\nen nog 2 andere");
});

test("quiet mornings, small costs and incomes", () => {
  assert.equal(run([]).reminder, null);
  assert.equal(run([item("2026-12-23", "Loon", 2000)]).reminder, null);
  const settings = { ...DEFAULT_REMINDERS, minAmount: 50, incomes: true };
  const { reminder } = run([item("2026-12-23", "Loon", 2000), item("2026-12-23", "Klein", -49.99)], { settings });
  assert.equal(plain(reminder?.title), "Morgen: Loon, € 2.000,00");
});

test("the first one starts tomorrow, or today when that's the day chosen", () => {
  const items = [item(today, "Vandaag", -1), item("2026-12-23", "Morgen", -2)];
  const state = { remindedThrough: null, warnedFor: null };
  assert.equal(plain(run(items, { state }).reminder?.title), "Morgen: Morgen, € 2,00");
  const settings = { ...DEFAULT_REMINDERS, daysBefore: 0 };
  assert.equal(plain(run(items, { state, settings }).reminder?.title), "Vandaag: Vandaag, € 1,00");
});

test("nothing is said twice, and a missed morning is made up for", () => {
  const items = [item(today, "Vandaag", -1), item("2026-12-23", "Morgen", -2)];
  assert.equal(run(items, { state: { remindedThrough: "2026-12-23", warnedFor: null } }).reminder, null);
  const { reminder } = run(items, { state: { remindedThrough: "2026-12-20", warnedFor: null } });
  assert.equal(plain(reminder?.title), "Binnenkort gaat er € 3,00 af");
  assert.equal(plain(reminder?.body), "di 22 dec: Vandaag € 1,00\nwo 23 dec: Morgen € 2,00");
});

test("going below zero is warned about once, unless it comes sooner", () => {
  const items = [item("2026-12-28", "Auto", -1023)];
  const first = run(items);
  assert.equal(first.reminder?.title, "Onder nul op 28 dec");
  assert.equal(plain(first.reminder?.body), "Zichtrekening komt dan op € -23,00.");
  assert.equal(first.reminder?.url, "/agenda?dag=2026-12-28");
  assert.equal(run(items, { state: first.state }).reminder, null);
  const sooner = [item("2026-12-26", "Boete", -1001), ...items];
  assert.equal(run(sooner, { state: first.state }).reminder?.title, "Onder nul op 26 dec");
  // Solved in between: a next time counts as new.
  assert.equal(run([], { state: first.state }).state.warnedFor, null);
  // Income the same day saves it; without a linked account there's nothing to tell.
  assert.equal(run([item("2026-12-28", "Loon", 50), ...items]).reminder, null);
  assert.equal(run(items, { balance: null }).reminder, null);
});
