import type { AgendaEvent } from "./agenda";
import { formatEUR } from "./format";
import type { DayKey } from "./month";
import { isDone, planCost, planName, type DayPlan } from "./plans";
import { addDays } from "./wealth-rules";

/** The agenda as a calendar other apps can follow (RFC 5545): pure. */

const LABELS: Record<AgendaEvent["kind"], string> = {
  income: "Vast inkomen",
  fixed: "Vaste kost",
  once: "Eenmalig",
  move: "Overschrijving",
  goal: "Spaardoel",
  plan: "Gepland",
};

const escape = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n").replace(/[\u0000-\u001f]/g, " ");
const compact = (day: DayKey) => day.replaceAll("-", "");

/** Lines may be 75 bytes long; the rest goes on, indented by a space. */
function fold(line: string): string {
  const out: string[] = [];
  let part = "";
  let size = 0;
  for (const char of line) {
    const bytes = new TextEncoder().encode(char).length;
    if (size + bytes > 75) {
      out.push(part);
      part = " ";
      size = 1;
    }
    part += char;
    size += bytes;
  }
  return [...out, part].join("\r\n");
}

/** A short fingerprint, so an entry's id doesn't spell out its name. */
function hash(text: string): string {
  let h = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) h = BigInt.asUintN(64, (h ^ BigInt(byte)) * 0x100000001b3n);
  return h.toString(36);
}

/** A Belgian time on a day, in UTC as calendars want it. */
export function utcStamp(day: DayKey, time: string): string {
  const wall = Date.parse(`${day}T${time}:00Z`);
  const inBrussels = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Brussels", dateStyle: "short", timeStyle: "medium" });
  // What the clock shows at that moment in UTC gives the offset; once more for the days it changes.
  let at = wall;
  for (let i = 0; i < 2; i++) at -= Date.parse(inBrussels.format(at).replace(" ", "T") + "Z") - wall;
  return new Date(at).toISOString().replace(/[-:]|\.\d+/g, "");
}

/** An hour later when no end was given, but never past midnight. */
const endOf = (time: string) => (time >= "23:00" ? "23:59" : `${String(Number(time.slice(0, 2)) + 1).padStart(2, "0")}${time.slice(2)}`);

const DETAILS = { task: "Taak", appointment: "Afspraak", birthday: "Verjaardag" } as const;

/** A plan as an event. Only appointments with a time make you look busy. */
function planLines(p: DayPlan, amounts: boolean, stamp: string, site: string): string[] {
  const cost = amounts ? planCost(p) : null;
  const a = p.kind === "appointment" ? p.appointment : null;
  const title = p.kind === "birthday" ? `${p.birthday.name} jarig${p.age ? ` (${p.age})` : ""}` : planName(p);
  const note = p.kind === "task" ? p.task.note : a?.note;
  return [
    "BEGIN:VEVENT",
    `UID:${hash(p.key)}@volt`,
    `DTSTAMP:${stamp}`,
    ...(a?.time
      ? [`DTSTART:${utcStamp(p.day, a.time)}`, `DTEND:${utcStamp(p.day, a.endTime ?? endOf(a.time))}`]
      : [`DTSTART;VALUE=DATE:${compact(p.day)}`, `DTEND;VALUE=DATE:${compact(addDays(p.day, 1))}`]),
    `SUMMARY:${escape(cost !== null ? `${title} ${formatEUR(-cost)}` : title)}`,
    `DESCRIPTION:${escape([DETAILS[p.kind], note].filter(Boolean).join("\n"))}`,
    ...(a?.place ? [`LOCATION:${escape(a.place)}`] : []),
    `URL:${site}/agenda?dag=${p.day}`,
    `TRANSP:${a?.time ? "OPAQUE" : "TRANSPARENT"}`,
    "END:VEVENT",
  ];
}

/**
 * Money is a whole day that doesn't make you look busy. Ids stay the
 * same from one fetch to the next, so apps change an event instead of adding it again.
 */
export function buildCalendar(
  events: AgendaEvent[],
  { amounts, site, now, plans = [] }: { amounts: boolean; site: string; now: Date; plans?: DayPlan[] },
): string {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, "");
  const seen = new Map<string, number>();
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Volt//Agenda//NL",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Volt",
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
  ];
  for (const p of plans) {
    if (p.kind !== "task" || !isDone(p.task)) lines.push(...planLines(p, amounts, stamp, site));
  }
  for (const e of [...events].sort((a, b) => a.day.localeCompare(b.day))) {
    // Two of the same on one day are told apart by their order.
    const same = e.once ? e.key : `${e.kind}|${e.name}|${e.day}`;
    const n = seen.get(same) ?? 0;
    seen.set(same, n + 1);
    const amount = `${e.amount > 0 && e.kind !== "goal" ? "+" : ""}${formatEUR(e.kind === "goal" ? e.amount : e.amount > 0 ? e.amount : -e.amount)}`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${hash(`${same}|${n}`)}@volt`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(e.day)}`,
      `DTEND;VALUE=DATE:${compact(addDays(e.day, 1))}`,
      `SUMMARY:${escape(amounts ? `${e.name} ${amount}` : e.name)}`,
      `DESCRIPTION:${LABELS[e.kind]}`,
      `URL:${site}/agenda?dag=${e.day}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
