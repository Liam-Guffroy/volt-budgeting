import { isDayKey, type DayKey } from "./month";
import { parseBalance } from "./wealth";

/**
 * Reads the CSV a bank exports. Every bank names and orders its columns its
 * own way, so they're recognised by their heading rather than per bank; lines
 * above the headings (Belfius puts its filters there) are skipped. Pure, and
 * used in the browser: the file itself is never sent anywhere.
 */

export interface BankLine {
  day: DayKey;
  /** Negative for money that went out. */
  amount: number;
  /** What the bank calls it ("Kaartbetaling"); empty when it doesn't say. */
  kind: string;
  /** Who it went to or came from, as far as the bank says; may be empty. */
  party: string;
  /** Everything else the bank wrote with it. */
  details: string;
  /** The line as it was, to recognise it in a later export. */
  raw: string;
}

export type BankParse =
  | { ok: true; lines: BankLine[]; otherCurrency: number }
  | { ok: false; error: string };

/** Headings per field, most telling first. Compared without accents or case. */
const COLUMNS = {
  day: [/^(boekingsdatum|boekdatum|uitvoeringsdatum|verrichtingsdatum|transactiedatum)/, /^(completed|booking|transaction) date/, /^date de (comptabilisation|l'execution|operation)/, /^(datum|date)\b/, /^started date/],
  amount: [/^(bedrag|amount|montant)/],
  debit: [/^(debet|debit|af)$/],
  credit: [/^(credit|bij)$/],
  party: [/^naam( van)?( de)? tegenpartij/, /^(nom|name).*(contrepartie|counterparty)/, /^(counterparty|begunstigde|merchant|payee) ?(name)?$/, /^tegenpartij$/],
  currency: [/^(munt|munteenheid|devies|valuta rekening|currency|devise)/],
  status: [/^(status|state|statut)$/],
  kind: [/^(type|soort)( (verrichting|transactie|transaction))?$/, /^(transactietype|mutatiesoort|type d'operation)$/],
};
const DETAILS = /omschrijving|beschrijving|mededeling|bericht|detail|transactie$|communicat|description|libelle|reference|referentie/;
/** A card number with its middle hidden: "6703 04XX XXXX 1234 5". */
const CARD = /\b\d{4} ?\d{2}[x*]{2} ?[x*]{4} ?\d{4}( \d)?(?!\d)/gi;
const REFUSED = /geweiger|refus|reject|reverted|failed|declined/i;

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f\ufeff]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Split CSV text into cells, quotes and line breaks inside them included. */
function split(text: string, separator: string): { cells: string[]; raw: string }[] {
  const rows: { cells: string[]; raw: string }[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let start = 0;
  const end = (at: number) => {
    cells.push(cell.trim());
    const raw = text.slice(start, at).trim();
    if (raw) rows.push({ cells, raw });
    cells = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (c === separator) {
      cells.push(cell.trim());
      cell = "";
    } else if (c === "\n") {
      end(i);
      start = i + 1;
    } else if (c !== "\r") cell += c;
  }
  end(text.length);
  return rows;
}

/** "21/12/2026", "21-12-26", "2026-12-21 18:04:11" or "20261221" as a day. */
export function parseDay(text: string): DayKey | null {
  const s = text.trim();
  const iso = s.match(/^(\d{4})-?(\d{2})-?(\d{2})(?!\d)/);
  const local = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/);
  const day = iso
    ? `${iso[1]}-${iso[2]}-${iso[3]}`
    : local
      ? `${local[3].length === 2 ? `20${local[3]}` : local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`
      : "";
  return isDayKey(day) ? day : null;
}

const parseAmount = (text: string) =>
  parseBalance(text.replace(/eur|\+/gi, "").replace(/['\u00a0\u202f]/g, "")) ?? null;

type Field = keyof typeof COLUMNS;

/** Which column holds what, or null when these cells aren't headings. */
function headings(cells: string[]): { at: Partial<Record<Field, number>>; details: number[] } | null {
  const names = cells.map(plain);
  const at: Partial<Record<Field, number>> = {};
  for (const field of Object.keys(COLUMNS) as Field[]) {
    for (const pattern of COLUMNS[field]) {
      const i = names.findIndex((n) => pattern.test(n));
      if (i >= 0) {
        at[field] = i;
        break;
      }
    }
  }
  const money = at.amount !== undefined || (at.debit !== undefined && at.credit !== undefined);
  if (at.day === undefined || !money) return null;
  return { at, details: names.flatMap((n, i) => (DETAILS.test(n) && i !== at.party && i !== at.kind ? [i] : [])) };
}

export function parseBank(text: string): BankParse {
  for (const separator of [";", ",", "\t"]) {
    const rows = split(text, separator);
    // The headings are near the top, whatever the bank puts above them.
    const top = rows.slice(0, 40).findIndex((r) => headings(r.cells));
    if (top < 0) continue;
    const { at, details } = headings(rows[top].cells)!;

    const lines: BankLine[] = [];
    let otherCurrency = 0;
    for (const { cells, raw } of rows.slice(top + 1)) {
      const get = (field: Field) => (at[field] === undefined ? "" : (cells[at[field]] ?? ""));
      const day = parseDay(get("day"));
      let amount = at.amount !== undefined ? parseAmount(get("amount")) : null;
      if (amount === null && (get("debit") || get("credit"))) {
        amount = Math.abs(parseAmount(get("credit")) ?? 0) - Math.abs(parseAmount(get("debit")) ?? 0);
      }
      if (!day || !amount || REFUSED.test(get("status"))) continue;
      const currency = get("currency").trim().toUpperCase();
      if (currency && currency !== "EUR") {
        otherCurrency++;
        continue;
      }
      lines.push({
        day,
        amount: Math.round(amount * 100) / 100,
        kind: get("kind").replace(/\s+/g, " ").trim(),
        party: get("party").replace(/\s+/g, " ").trim(),
        details: details
          .map((i) => cells[i] ?? "")
          // Some banks repeat the message in a longer column.
          .filter((c, i, all) => c && !all.some((o, j) => j !== i && o.includes(c) && (o.length > c.length || j < i)))
          .join(" ").replace(/\s+/g, " ").trim(),
        raw,
      });
    }
    if (lines.length > 0 || otherCurrency > 0) return { ok: true, lines, otherCurrency };
    return { ok: false, error: "In dit bestand staan geen verrichtingen." };
  }
  return {
    ok: false,
    error:
      "Dit bestand herken ik niet. Kies de CSV-export van je bank, met kolommen voor de datum en het bedrag.",
  };
}

/** Words that say how was paid, not where. */
const NOISE =
  /\b(aankoop|betaling|bancontact|maestro|visa|mastercard|debit|contactloos|contactloze|met|via|kaart|debetkaart|kredietkaart|kbc-?debetkaart|payconiq|google pay|apple pay|om|uur|terminal|kaartnummer|valutadatum|instantoverschrijving|overschrijving|europese|domiciliering|naar|van|referte|ref|uitgevoerd|op|bankreferentie|nummer|bvba|bv|nv|sa|srl|vof|cvba|belgium|belgie|be)\b/gi;

const titleCase = (s: string) =>
  s.toLowerCase().replace(/(^|[\s\-'(])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());

/**
 * BNP Paribas Fortis and Fintro write a card payment as shop, then town
 * ("QUICK LIER LIER"), and repeat that around the card number in the details.
 * Only then is the last word surely the town, which the name can do without.
 */
function withoutTown({ party, details }: Pick<BankLine, "party" | "details">): string {
  const words = party.split(" ");
  if (words.length < 2 || !details.startsWith(party) || details.search(CARD) < 0) return party;
  const bare = (w: string) => plain(w).replace(/[^\p{L}\p{N}]/gu, "");
  const town = bare(words[words.length - 1]);
  const shop = words.filter((w) => bare(w) !== town).join(" ");
  return shop || party;
}

/** What the bank wrote with a line, without repeating itself or the card. */
export function bankText({ kind, party, details }: Pick<BankLine, "kind" | "party" | "details">): string {
  const rest = (party ? details.split(party).join(" ") : details).replace(CARD, " ").replace(/\s+/g, " ").trim();
  return [kind, party, rest].filter(Boolean).join(", ");
}

/** Known names as they're looked for, longest first; made once per list. */
const prepared = new WeakMap<string[], { name: string; find: string }[]>();
function lookFor(known: string[]) {
  let list = prepared.get(known);
  if (!list) {
    list = known
      .filter((k) => plain(k).length >= 3)
      .sort((a, b) => b.length - a.length)
      .map((name) => ({ name, find: ` ${plain(name).replace(/[^\p{L}\p{N}]+/gu, " ").trim()} ` }));
    prepared.set(known, list);
  }
  return list;
}

/**
 * A short name for a line. Cash is just that, wherever the machine was. A name used before that appears in it wins (so
 * "COLRUYT GENT 3456" becomes "Colruyt" again), the longest first; otherwise
 * what the bank says, without card numbers, times and the like.
 */
export function nameFor(
  line: Pick<BankLine, "party" | "details"> & { kind?: string },
  known: string[],
): string {
  const kind = plain(line.kind ?? "");
  if (/^(geldopname|geldopneming|geldautomaat|retrait|cash withdrawal|atm\b)/.test(kind)) return "Geldopname";
  if (/^(geldstorting|cash ?storting|versement d'especes|cash deposit)/.test(kind)) return "Geldstorting";

  const hay = ` ${plain(`${line.party} ${line.details}`).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const match = lookFor(known).find((k) => hay.includes(k.find));
  if (match) return match.name;

  const source = withoutTown(line) || line.details.replace(CARD, " ").trim() || line.kind || "";
  const words = source
    .replace(/\d{1,2}[./:-]\d{2}([./:-]\d{2,4})?/g, " ")
    .replace(/\b\w*\d{3,}\w*\b/g, " ")
    .replace(/\b\d+\b/g, " ")
    .replace(NOISE, " ")
    .replace(/[^\p{L}\p{N}&'.\- ]+/gu, " ")
    .replace(/(^|\s)[.\-']+(?=\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 4)
    .join(" ");
  const name = words.length >= 2 ? words : source.slice(0, 40);
  // Banks shout; a name in mixed case was typed by someone and stays.
  return (name === name.toUpperCase() ? titleCase(name) : name).slice(0, 60) || "Verrichting";
}

/**
 * Money moved between two of your own accounts is in both their exports, once
 * out and once in: neither is a cost or an income. Marks both halves: the same
 * amount the other way, in another file, at most three days apart.
 */
export function betweenAccounts(lines: (Pick<BankLine, "day" | "amount"> & { file: number })[]): boolean[] {
  const own = lines.map(() => false);
  const incoming = new Map<number, number[]>();
  lines.forEach((l, i) => {
    if (l.amount > 0) incoming.set(l.amount, [...(incoming.get(l.amount) ?? []), i]);
  });
  lines.forEach((l, i) => {
    if (l.amount >= 0) return;
    const away = (j: number) => Math.abs(Date.parse(lines[j].day) - Date.parse(l.day)) / DAY;
    const [match] = (incoming.get(-l.amount) ?? [])
      .filter((j) => !own[j] && lines[j].file !== l.file && away(j) <= 3)
      .sort((a, b) => away(a) - away(b));
    if (match !== undefined) own[i] = own[match] = true;
  });
  return own;
}

export interface KnownEntry {
  day: DayKey;
  name: string;
  /** Negative for a cost. */
  amount: number;
}

const DAY = 86400000;

/**
 * Why a line probably shouldn't be added: it's one of the fixed costs or
 * incomes (they count every month already), or it was entered by hand. Each
 * entry explains at most one line. Null = looks new.
 */
export function explain(
  lines: Pick<BankLine, "day" | "amount">[],
  entries: KnownEntry[],
  fixed: { name: string; amount: number }[],
): ({ kind: "fixed" | "entered"; name: string } | null)[] {
  const free = new Set(entries);
  return lines.map((line) => {
    let best: KnownEntry | null = null;
    let distance = 3.5;
    for (const e of free) {
      if (Math.abs(e.amount - line.amount) > 0.005) continue;
      const d = Math.abs(Date.parse(e.day) - Date.parse(line.day)) / DAY;
      if (d < distance) {
        best = e;
        distance = d;
      }
    }
    if (best) {
      free.delete(best);
      return { kind: "entered", name: best.name };
    }
    const same = fixed.find((f) => Math.abs(f.amount - line.amount) < 0.005);
    return same ? { kind: "fixed", name: same.name } : null;
  });
}
