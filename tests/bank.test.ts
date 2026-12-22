import assert from "node:assert/strict";
import test from "node:test";
import { explain, nameFor, parseBank, parseDay } from "../src/lib/bank";
import { toCsv, csvCell } from "../src/lib/csv";

test("dates as banks write them", () => {
  for (const s of ["21/12/2026", "21-12-26", "2026-12-21 18:04:11", "20261221"]) assert.equal(parseDay(s), "2026-12-21");
  assert.equal(parseDay("31/02/2026"), null);
});

test("headings below the bank's own lines, comma amounts and quotes", () => {
  const file = [
    "Rekening;BE00 0000",
    "",
    "Boekingsdatum;Naam tegenpartij;Mededeling;Bedrag;Munt",
    '21/12/2026;COLRUYT GENT;"brood; melk";-1.023,45;EUR',
    "20/12/2026;Jan;cadeau;25,00;EUR",
    "20/12/2026;Shop;usd;-5,00;USD",
  ].join("\r\n");
  const r = parseBank(file);
  assert.ok(r.ok);
  assert.deepEqual(r.lines.map((l) => [l.day, l.amount, l.party]), [
    ["2026-12-21", -1023.45, "COLRUYT GENT"],
    ["2026-12-20", 25, "Jan"],
  ]);
  assert.equal(r.lines[0].details, "brood; melk");
  assert.equal(r.otherCurrency, 1);
});

test("something else than a bank export is refused", () => {
  assert.equal(parseBank("hallo\ndit is tekst").ok, false);
});

test("a name used before wins over what the bank shouts", () => {
  assert.equal(nameFor({ party: "COLRUYT 3456 GENT", details: "" }, ["Colruyt"]), "Colruyt");
  assert.equal(nameFor({ party: "BAKKERIJ PEETERS", details: "" }, []), "Bakkerij Peeters");
});

test("what was entered or is fixed is recognised, once each", () => {
  const lines = [
    { day: "2026-12-02", amount: -20 },
    { day: "2026-12-02", amount: -20 },
    { day: "2026-12-01", amount: -700 },
  ];
  const why = explain(lines, [{ day: "2026-12-01", name: "Colruyt", amount: -20 }], [{ name: "Huur", amount: -700 }]);
  assert.deepEqual(why, [{ kind: "entered", name: "Colruyt" }, null, { kind: "fixed", name: "Huur" }]);
});

test("a name can't turn into a formula in a spreadsheet", () => {
  assert.ok(!/(^|;|\n)"?=/.test(toCsv(["Naam"], [[csvCell("=1+1")]])));
});
