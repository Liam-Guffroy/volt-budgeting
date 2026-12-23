import assert from "node:assert/strict";
import test from "node:test";
import { budgetProgress } from "../src/lib/budgets";
import type { UpcomingItem } from "../src/lib/upcoming";
import { buildWeekly } from "../src/lib/weekly";

// A Sunday; its week starts on the 21st.
const today = "2026-12-27";
const cost = (day: string, name: string, amount: number) => ({ day, name, amount });
const item = (day: string, amount: number): UpcomingItem => ({ day, name: "x", amount, counts: true, kind: "fixed" });
const plain = (s?: string) => s?.replace(/\u00a0/g, " ");
const run = (costs: ReturnType<typeof cost>[], ahead: UpcomingItem[] = [], budgets: Parameters<typeof buildWeekly>[0]["budgets"] = []) =>
  buildWeekly({ costs, ahead, budgets, today });

test("the week, what's usual, the largest category and next week", () => {
  const usual = ["2026-11-30", "2026-12-07", "2026-12-14"].map((d) => cost(d, "Boodschappen", 100));
  const summary = run(
    [...usual, cost("2026-12-21", "Boodschappen", 40), cost("2026-12-24", "boodschappen", 10), cost("2026-12-27", "Tanken", 30)],
    [item("2026-12-28", -780), item("2027-01-03", -20), item("2027-01-03", 100), item("2027-01-04", -999)],
  );
  assert.equal(plain(summary?.title), "Deze week € 80,00 uitgegeven");
  assert.equal(
    plain(summary?.body),
    "€ 20 minder dan in een gewone week.\nHet meest aan Boodschappen: € 50,00.\nVolgende week gaat er € 800,00 af en komt er € 100,00 binnen.",
  );
  assert.equal(summary?.url, "/agenda?week=2026-12-27");
});

test("too little to know what's usual says nothing about it", () => {
  assert.equal(run([cost("2026-12-14", "A", 5), cost("2026-12-22", "A", 9)])?.body, "Alles aan A.");
});

test("a quiet week still tells what's coming, and no news is no notification", () => {
  const summary = run([], [item("2026-12-28", -780)]);
  assert.equal(plain(summary?.title), "Volgende week gaat er € 780,00 af");
  assert.equal(summary?.url, "/agenda?week=2026-12-28");
  assert.equal(run([]), null);
});

test("budgets that are used up are named", () => {
  const budgets = budgetProgress(
    ["A", "B"].map((name, i) => ({ id: i, name, key: name.toLowerCase(), amount: 10 })),
    [{ name: "A", amount: 11 }, { name: "B", amount: 9 }],
  );
  assert.match(run([cost(today, "A", 11)], [], budgets)!.body, /Over budget deze maand: A\.$/);
  assert.match(run([cost(today, "B", 9)], [], budgets.slice(1))!.body, /Budget bijna op: B\.$/);
});
