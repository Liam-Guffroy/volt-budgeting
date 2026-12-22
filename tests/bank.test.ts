import assert from "node:assert/strict";
import test from "node:test";
import { bankText, betweenAccounts, explain, nameFor, parseBank, parseDay } from "../src/lib/bank";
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

test("an export of BNP Paribas Fortis or Fintro", () => {
  // Made-up lines in the shape of a real export, byte order mark included.
  const card = "6703 04XX XXXX 1234 5";
  const file = [
    "\ufeffVolgnummer;Uitvoeringsdatum;Valutadatum;Bedrag;Valuta rekening;Rekeningnummer;Type verrichting;Tegenpartij;Naam van de tegenpartij;Mededeling;Details;Status;Reden van weigering",
    `2026-00006;29/12/2026;28/12/2026;-50,00;EUR;BE00;Geldopname met kaart;;GENT GENT;;GENT GENT ${card} GENT GENT;Geaccepteerd;`,
    `2026-00005;17/12/2026;17/12/2026;-4,54;EUR;BE00;Kaartbetaling;;LIDL 216 GENT;;LIDL 216 GENT ${card} LIDL 216 GENT;Geaccepteerd;`,
    `2026-00004;16/12/2026;16/12/2026;-7,10;EUR;BE00;Kaartbetaling;;Q8 AALST. AALST;;Q8 AALST. AALST ${card} Q8 AALST. AALST;Geaccepteerd;`,
    `2026-00003;08/12/2026;08/12/2026;75,00;EUR;BE00;Geldstorting via kaart;;;;${card} ;Geaccepteerd;`,
    "2026-00002;03/12/2026;03/12/2026;20,00;EUR;BE00;Overschrijving in euro;BE11;PEETERS AN;etentje;PEETERS AN etentje;Geaccepteerd;",
    `2026-00001;02/12/2026;02/12/2026;-9,00;EUR;BE00;Kaartbetaling;;SHOP GENT;;SHOP GENT ${card} SHOP GENT;Geweigerd;saldo`,
    "",
  ].join("\r\n");
  const r = parseBank(file);
  assert.ok(r.ok);
  assert.deepEqual(
    r.lines.map((l) => [l.day, l.amount, nameFor(l, [])]),
    [
      ["2026-12-29", -50, "Geldopname"],
      ["2026-12-17", -4.54, "Lidl"],
      ["2026-12-16", -7.1, "Q8"],
      ["2026-12-08", 75, "Geldstorting"],
      ["2026-12-03", 20, "Peeters An"],
    ],
  );
  assert.equal(bankText(r.lines[1]), "Kaartbetaling, LIDL 216 GENT");
  assert.equal(bankText(r.lines[4]), "Overschrijving in euro, PEETERS AN, etentje");
});

test("only a bank that writes the town gets it taken off", () => {
  assert.equal(nameFor({ kind: "Kaartbetaling", party: "ALBERT HEIJN", details: "contactloos" }, []), "Albert Heijn");
  assert.equal(nameFor({ party: "FNAC BRUGGE", details: "" }, []), "Fnac Brugge");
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

test("money between two of your own accounts is neither cost nor income", () => {
  const lines = [
    { day: "2026-12-10", amount: -200, file: 0 }, // to savings
    { day: "2026-12-11", amount: 200, file: 1 },
    { day: "2026-12-12", amount: 200, file: 1 }, // someone else's 200
    { day: "2026-12-01", amount: -15, file: 0 }, // bought and refunded, one account
    { day: "2026-12-02", amount: 15, file: 0 },
    { day: "2026-12-20", amount: -30, file: 0 }, // too far apart
    { day: "2026-12-28", amount: 30, file: 1 },
  ];
  assert.deepEqual(betweenAccounts(lines), [true, true, false, false, false, false, false]);
});

test("a name can't turn into a formula in a spreadsheet", () => {
  assert.ok(!/(^|;|\n)"?=/.test(toCsv(["Naam"], [[csvCell("=1+1")]])));
});
