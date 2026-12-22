import assert from "node:assert/strict";
import test from "node:test";
import { shiftMonth, daysIn, isDayKey } from "../src/lib/month";
import { addMonths, upcomingDue } from "../src/lib/reserve";
import { runBalance, upcoming } from "../src/lib/upcoming";
import { worthOn, type WealthAccount } from "../src/lib/wealth";
import { addDays, monthlyDays, notYetDeposited, occurrences } from "../src/lib/wealth-rules";

test("months and days", () => {
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(daysIn("2028-02"), 29);
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(isDayKey("2026-02-30"), false);
});

test("day 31 is the last day of a shorter month", () => {
  assert.deepEqual(monthlyDays(31, "2026-01-31", "2026-04-30"), ["2026-02-28", "2026-03-31", "2026-04-30"]);
});

test("a bill's date rolls forward by its period", () => {
  assert.equal(upcomingDue("2025-03-15", 12, "2026-12-22"), "2027-03-15");
});

test("weekly payments start after today", () => {
  assert.deepEqual(occurrences("2026-12-01", "weekly", "2026-12-22", "2027-01-05"), ["2026-12-29", "2027-01-05"]);
});

test("the coming days: income first, then costs, with the lowest balance", () => {
  const { items, undated } = upcoming(
    {
      costs: [
        { id: 1, name: "Huur", amount: 700, frequency: "monthly", payDay: 1, nextDue: null },
        { id: 2, name: "Onbekend", amount: 10, frequency: "monthly", payDay: null, nextDue: null },
      ],
      incomes: [{ name: "Loon", amount: 2000, payDay: 5 }],
      dated: [],
      rules: [],
      linked: null,
    },
    "2026-12-22",
    "2027-01-21",
  );
  assert.deepEqual(items.map((i) => [i.day, i.amount]), [["2027-01-01", -700], ["2027-01-05", 2000]]);
  assert.equal(undated, 1);
  const run = runBalance(items, 500);
  assert.equal(run.end, 1800);
  assert.deepEqual(run.lowest, { day: "2027-01-01", balance: -200 });
});

const account = (over: Partial<WealthAccount>): WealthAccount => ({
  id: 1,
  name: "x",
  kind: "zicht",
  linkedFrom: null,
  incomeDay: null,
  costsDay: null,
  balances: [{ id: 1, day: "2026-01-01", amount: 1000 }],
  flows: [],
  ...over,
} as WealthAccount);

test("worth: the last balance plus what moved, a debt stops at zero", () => {
  assert.equal(worthOn(account({ flows: [{ day: "2026-01-10", amount: -100 }] } as never), "2026-02-01"), 900);
  assert.equal(worthOn(account({ kind: "schuld" }), "2026-02-01"), -1000);
  assert.equal(worthOn(account({ kind: "schuld", flows: [{ day: "2026-01-10", amount: 1500 }] } as never), "2026-02-01"), 0);
});

test("worth: a yearly change compounds from the balance on", () => {
  assert.ok(Math.abs(worthOn(account({ kind: "voertuig", yearlyChange: -15 }), "2027-01-01") - 850) < 1);
});

test("a planned deposit that came a day early isn't counted again", () => {
  const plan = (day: string, amount = 200.39) => ({ day, amount });
  const real = [plan("2026-11-23"), { day: "2026-12-10", amount: 400 }, plan("2026-12-21")];
  assert.deepEqual(notYetDeposited([plan("2026-12-22")], real), []);
  // Next month's is new, and so is one with another amount.
  assert.deepEqual(notYetDeposited([plan("2026-12-22"), plan("2027-01-21")], real), [plan("2027-01-21")]);
  assert.deepEqual(notYetDeposited([plan("2026-12-11")], real), [plan("2026-12-11")]);
  // Weekly: each real one covers a single planned one.
  const week = [plan("2026-12-01", 50), plan("2026-12-08", 50), plan("2026-12-11", 50)];
  assert.deepEqual(notYetDeposited(week, week.slice(0, 2)), [week[2]]);
});
