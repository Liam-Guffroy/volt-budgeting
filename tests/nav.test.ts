import assert from "node:assert/strict";
import test from "node:test";
import { NAV_LOOKS, nextLook, PAGES, SIDE_GROUPS, toNavLook } from "../src/lib/nav";

test("stepping through the menus visits each one and comes back round", () => {
  let look = toNavLook(undefined);
  assert.equal(look, "boven");
  const seen = NAV_LOOKS.map(() => (look = nextLook(look, 1)));
  assert.equal(new Set(seen).size, NAV_LOOKS.length);
  assert.equal(look, "boven");
  assert.equal(nextLook("boven", -1), NAV_LOOKS.at(-1)!.key);
  assert.equal(toNavLook("iets anders"), "boven");
});

test("every page is in the sidebar; account and beheer sit elsewhere", () => {
  const listed = [...SIDE_GROUPS.flat(), "account", "beheer"].sort();
  assert.deepEqual(listed, PAGES.map((p) => p.key).sort());
});
