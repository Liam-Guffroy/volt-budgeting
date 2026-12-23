import assert from "node:assert/strict";
import test from "node:test";
import { PAGES, SIDE_GROUPS } from "../src/lib/nav";

test("every page is in the sidebar once; account and beheer sit elsewhere", () => {
  const listed = [...SIDE_GROUPS.flat(), "account", "beheer"].sort();
  assert.deepEqual(listed, PAGES.map((p) => p.key).sort());
});
