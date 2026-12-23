import assert from "node:assert/strict";
import test from "node:test";
import { spendingLevels, weekdayAverages } from "../src/lib/spending";

test("days are coloured by group, so one huge day doesn't flatten the rest", () => {
  const levels = spendingLevels({ "2026-01-01": 5, "2026-01-02": 10, "2026-01-03": 20, "2026-01-04": 9000, "2026-01-05": 0 });
  assert.deepEqual(levels, { "2026-01-01": 1, "2026-01-02": 2, "2026-01-03": 3, "2026-01-04": 4 });
  const same = spendingLevels({ a: 5, b: 5, c: 5 });
  assert.equal(new Set(Object.values(same)).size, 1);
  assert.deepEqual(spendingLevels({}), {});
});

test("the average per weekday counts the days without costs too", () => {
  // 1 December 2026 is a Tuesday; 14 days hold every weekday twice.
  const avg = weekdayAverages({ "2026-12-01": 10, "2026-12-05": 30, "2026-12-12": 50 }, "2026-12-01", "2026-12-14");
  assert.deepEqual(avg, [0, 5, 0, 0, 0, 40, 0]);
});
