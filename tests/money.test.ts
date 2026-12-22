import assert from "node:assert/strict";
import test from "node:test";
import { summarize } from "../src/lib/budget";
import { budgetProgress, budgetProposals } from "../src/lib/budgets";
import { categoryChanges, costChanges } from "../src/lib/compare";
import { goalProgress } from "../src/lib/goals";
import { openBalances, transfersFor } from "../src/lib/settle";
import { categoryMonths } from "../src/lib/stats";

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.005, `${a} is not ${b}`);

test("a month: income minus fixed, reserve and one-time costs", () => {
  const s = summarize(
    2000,
    [
      { id: 1, name: "Huur", amount: 700, frequency: "monthly" },
      { id: 2, name: "Verzekering", amount: 120, frequency: "yearly" },
    ],
    [{ id: 1, name: "Colruyt", amount: 50 }],
    [{ id: 1, name: "Terugbetaling", amount: 25 }],
  );
  near(s.regularTotal, 700);
  near(s.reserveTotal, 10);
  near(s.remaining, 2000 + 25 - 700 - 10 - 50);
});

test("a budget warns from 80% and says when it's over", () => {
  const budget = [{ id: 1, name: "Eten", key: "eten", amount: 100 }];
  const state = (amount: number) => budgetProgress(budget, [{ name: "Eten", amount }])[0].state;
  assert.equal(state(79), "ok");
  assert.equal(state(85), "near");
  assert.equal(state(101), "over");
});

test("budget proposals: average, rounded up, only for regular categories without one", () => {
  const rows = [
    { name: "Eten", amount: 301, months: 3 },
    { name: "Vrije tijd", amount: 100, months: 2 },
    { name: "Zetel", amount: 900, months: 1 },
    { name: "Koffie", amount: 12, months: 3 },
  ];
  assert.deepEqual(budgetProposals(rows, [{ key: "eten" }], 3), [{ name: "Vrije tijd", amount: 35 }]);
});

test("fixed costs that changed, came or went", () => {
  const cost = (name: string, amount: number) => ({ id: 0, name, amount, frequency: "monthly" as const });
  const changes = costChanges(
    [cost("Huur", 700), cost("Netflix", 15), cost("Internet", 50)],
    [cost("Huur", 720), cost("Internet", 50), cost("Gym", 30)],
  );
  assert.deepEqual(
    changes.map((c) => [c.name, c.before, c.after, c.difference]),
    [
      ["Gym", null, 30, 30],
      ["Huur", 700, 720, 20],
      ["Netflix", 15, null, -15],
    ],
  );
});

test("categories side by side leave out what didn't change", () => {
  assert.deepEqual(
    categoryChanges([{ name: "Eten", amount: 10 }, { name: "Auto", amount: 5 }], [{ name: "eten", amount: 12 }, { name: "Auto", amount: 5 }]),
    [{ name: "Eten", before: 10, after: 12, difference: 2 }],
  );
});

test("category months: a running month doesn't pull the average down", () => {
  const entries = [
    { date: "2026-10-03", name: "Eten", amount: 100 },
    { date: "2026-11-03", name: "Eten", amount: 200 },
    { date: "2026-12-03", name: "Eten", amount: 10 },
  ];
  const [row] = categoryMonths(entries, ["2026-10", "2026-11", "2026-12"], true);
  assert.deepEqual(row.totals, [100, 200, 10]);
  near(row.average, 150);
});

test("settling: half each, minus what was paid back", () => {
  const paid = new Map([[1, 100], [2, 40]]);
  assert.deepEqual(transfersFor(openBalances([1, 2], paid, [])), [{ from: 2, to: 1, amount: 30 }]);
  assert.deepEqual(transfersFor(openBalances([1, 2], paid, [{ from: 2, to: 1, amount: 30 }])), []);
});

test("settling: never loses a cent and needs few payments", () => {
  for (const total of [10, 0.01, 0.02, 99.99, 1234.57]) {
    const open = openBalances([1, 2, 3], new Map([[2, total]]), []);
    near([...open.values()].reduce((a, b) => a + b, 0), 0);
    assert.ok(transfersFor(open).length <= 2);
  }
});

test("goals on one account share its balance, soonest first", () => {
  const goal = (id: number, target: number, byDay: string | null) => ({ id, name: `${id}`, target, byDay, accountId: 9, saved: 0 });
  const [first, second] = goalProgress(
    [goal(1, 500, null), goal(2, 300, "2027-06-01")],
    new Map([[9, { balance: 400, growth: 50 }]]),
    "2026-12-22",
  );
  assert.equal(first.id, 2);
  near(first.has, 300);
  near(second.has, 100);
  assert.equal(second.expected, "2027-08-22");
});
