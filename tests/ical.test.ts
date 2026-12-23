import assert from "node:assert/strict";
import test from "node:test";
import type { AgendaEvent } from "../src/lib/agenda";
import { buildCalendar } from "../src/lib/ical";

const options = { amounts: true, site: "https://volt.test", now: new Date("2026-12-23T08:00:00.123Z") };
const event = (over: Partial<AgendaEvent>): AgendaEvent => ({ key: "k", day: "2026-12-31", name: "Huur", amount: -780, kind: "fixed", ...over });
const unfold = (s: string) => s.replace(/\r\n /g, "").replace(/\u00a0/g, " ");

test("a cost is a whole day, over the turn of the year too", () => {
  const ics = unfold(buildCalendar([event({})], options));
  assert.match(ics, /^BEGIN:VCALENDAR\r\nVERSION:2.0\r\n/);
  assert.match(ics, /DTSTAMP:20261223T080000Z\r\nDTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\nSUMMARY:Huur € 780\\,00\r\n/);
  assert.match(ics, /URL:https:\/\/volt.test\/agenda\?dag=2026-12-31\r\n/);
  assert.ok(ics.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n"));
});

test("amounts can be left out, incomes get a plus", () => {
  assert.match(unfold(buildCalendar([event({ name: "Loon", amount: 2240 })], options)), /SUMMARY:Loon \+€ 2.240\\,00\r\n/);
  const without = unfold(buildCalendar([event({})], { ...options, amounts: false }));
  assert.match(without, /SUMMARY:Huur\r\n/);
  assert.doesNotMatch(without, /780/);
});

test("names can't break out of their line, and long ones are folded by bytes", () => {
  const ics = buildCalendar([event({ name: "A;B,C\\D\r\nEND:VCALENDAR\r\n" + "é€😀".repeat(40) })], options);
  assert.equal(ics.split("\r\n").filter((l) => l === "END:VCALENDAR").length, 1);
  for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.ok(unfold(ics).includes("A\\;B\\,C\\\\D\\nEND:VCALENDAR\\n" + "é€😀".repeat(40)));
});

test("ids are unique, and the same on the next fetch", () => {
  const events = [event({}), event({}), event({ day: "2027-01-31" }), event({ once: { type: "expense", id: 4 }, key: "expense-4", kind: "once" })];
  const ids = (e: AgendaEvent[]) => buildCalendar(e, options).match(/UID:.*/g)!;
  assert.equal(new Set(ids(events)).size, 4);
  assert.deepEqual(ids(events), ids(events));
  // Another day or price for something planned is still the same event.
  assert.equal(ids([events[3]])[0], ids([{ ...events[3], day: "2027-02-01", amount: -9 }])[0]);
});
