import type { AgendaEvent } from "./agenda";
import { formatEUR } from "./format";
import type { DayKey } from "./month";
import { addDays } from "./wealth-rules";

/** The agenda as a calendar other apps can follow (RFC 5545): pure. */

const LABELS: Record<AgendaEvent["kind"], string> = {
  income: "Vast inkomen",
  fixed: "Vaste kost",
  once: "Eenmalig",
  move: "Overschrijving",
  goal: "Spaardoel",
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

/**
 * Every event is a whole day that doesn't make you look busy. Ids stay the
 * same from one fetch to the next, so apps change an event instead of adding it again.
 */
export function buildCalendar(
  events: AgendaEvent[],
  { amounts, site, now }: { amounts: boolean; site: string; now: Date },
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
