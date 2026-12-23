import assert from "node:assert/strict";
import test from "node:test";
import { buildAgenda, dayTotal, lowestWith, plannedDays, weekNumber, weekStart } from "../src/lib/agenda";
import { monthBounds } from "../src/lib/month";
import type { UpcomingInput } from "../src/lib/upcoming";
import { takeDate } from "../src/lib/when";

const input: UpcomingInput = {
  costs: [{ id: 1, name: "Huur", amount: 700, frequency: "monthly", payDay: 1, nextDue: null }],
  incomes: [{ name: "Loon", amount: 2000, payDay: 25 }],
  dated: [
    { day: "2026-12-10", name: "Bakker", amount: -5, once: { type: "expense", id: 7 } },
    { day: "2027-01-15", name: "Tandarts", amount: -80.1, once: { type: "expense", id: 8 } },
  ],
  rules: [],
  linked: { id: 1, linkedFrom: "2026-01-01", incomeDay: null, costsDay: null },
};
const today = "2026-12-22";
const goals = [{ id: 3, name: "Vakantie", target: 900, byDay: "2027-01-31" }];
const has100 = () => 100;

test("a day's total: costs against income, without goals", () => {
  assert.equal(dayTotal([{ amount: 0.1, kind: "once" }, { amount: 0.2, kind: "once" }]), 0.3);
  assert.equal(dayTotal([{ amount: 2000, kind: "income" }, { amount: -700.5, kind: "fixed" }]), 1299.5);
  assert.equal(dayTotal([{ amount: -50, kind: "move" }, { amount: 900, kind: "goal" }]), -50);
  assert.equal(dayTotal([{ amount: 900, kind: "goal" }]), null);
  assert.equal(dayTotal([]), null);
});

test("this month: all of it on the calendar, only what's left to come adds up", () => {
  const a = buildAgenda(input, goals, monthBounds("2026-12"), today, has100);
  assert.deepEqual(a.events.map((e) => [e.day, e.name]), [
    ["2026-12-01", "Huur"],
    ["2026-12-10", "Bakker"],
    ["2026-12-25", "Loon"],
  ]);
  assert.deepEqual([a.toPay, a.toGet], [0, 2000]);
  assert.equal(a.balances["2026-12-24"], 100);
  assert.equal(a.balances["2026-12-25"], 2100);
  assert.deepEqual(a.lowest, { day: today, balance: 100 });
});

test("a later month starts from everything that comes before it", () => {
  const a = buildAgenda(input, goals, monthBounds("2027-01"), today, has100);
  assert.equal(a.balances["2027-01-01"], 1400);
  assert.equal(a.balances["2027-01-15"], 1319.9);
  assert.deepEqual(a.lowest, { day: "2027-01-15", balance: 1319.9 });
  assert.equal(a.events.at(-1)?.kind, "goal");
  // A goal is a date to reach, not money that leaves.
  assert.equal(a.balances["2027-01-31"], 3319.9);
});

test("a finished month lists only what was entered", () => {
  const a = buildAgenda({ ...input, dated: [{ ...input.dated[0], day: "2026-11-03" }] }, [], monthBounds("2026-11"), today, null);
  assert.deepEqual(a.events.map((e) => e.key), ["expense-7"]);
  assert.deepEqual(a.balances, {});
  assert.equal(a.toPay, -5);
});

test("what planning something does to the lowest balance", () => {
  const { balances } = buildAgenda(input, [], monthBounds("2027-01"), today, has100);
  const days = plannedDays("2027-01-20", "weekly", 2);
  assert.deepEqual(days, ["2027-01-20", "2027-01-27"]);
  // Past the month: the rent of 1 February makes it worse than the 20th.
  assert.deepEqual(lowestWith(balances, days, -1400, today), { day: "2027-02-01", balance: -180.1 });
});

test("repeating from the 31st keeps to the end of the month", () => {
  assert.deepEqual(plannedDays("2027-01-31", "monthly", 3), ["2027-01-31", "2027-02-28", "2027-03-31"]);
  assert.deepEqual(plannedDays("2027-01-31", "once", 9), ["2027-01-31"]);
  assert.equal(plannedDays("2027-01-01", "quarterly", 36).length, 36);
});

test("a date at the end of what was typed", () => {
  const day = (s: string) => takeDate(s, today)?.day ?? null;
  assert.equal(day("tandarts 80 15/1"), "2027-01-15");
  assert.equal(day("bakker 5 20/12"), "2026-12-20");
  assert.equal(day("tandarts 80 op 3 maart"), "2027-03-03");
  assert.equal(day("auto 80 1/3/2028"), "2028-03-01");
  assert.equal(day("bakker 5 morgen"), "2026-12-23");
  assert.equal(day("bakker 5 dinsdag"), "2026-12-29"); // today is one: the next
  for (const s of ["iphone 15", "colruyt 23,50", "feest 31/2", "vrijdag"]) assert.equal(day(s), null, s);
  assert.equal(takeDate("tandarts 80 15/1", today)?.rest, "tandarts 80");
});

test("a week over two months: past ones only what was entered, this one all", () => {
  const dated = [{ ...input.dated[0], day: "2026-11-30" }];
  const costs = [...input.costs, { ...input.costs[0], id: 2, name: "Oud", payDay: 30 }];
  const a = buildAgenda({ ...input, costs, dated }, [], { first: "2026-11-30", last: "2026-12-06" }, today, has100);
  assert.deepEqual(a.events.map((e) => e.name), ["Bakker", "Huur"]);
  assert.equal(a.toPay, -705);
});

test("weeks start on Monday and are numbered the Belgian way", () => {
  assert.equal(weekStart("2026-12-22"), "2026-12-21");
  assert.equal(weekStart("2026-12-27"), "2026-12-21");
  assert.equal(weekStart("2026-12-21"), "2026-12-21");
  assert.deepEqual(["2026-12-21", "2026-12-28", "2027-01-04", "2024-12-30", "2025-01-06"].map(weekNumber), [52, 53, 1, 1, 2]);
});
