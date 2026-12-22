import type { DayKey } from "./month";

/** Kinds of accounts and possessions on /vermogen, in the order they're listed. */
export const WEALTH_KINDS = {
  zicht: "Zichtrekening",
  spaar: "Spaarrekening",
  cash: "Cash",
  pensioen: "Pensioensparen",
  belegging: "Andere belegging",
  woning: "Woning of grond",
  voertuig: "Voertuig",
  bezit: "Andere bezitting",
  schuld: "Lening of schuld",
} as const;

export type WealthKind = keyof typeof WEALTH_KINDS;
export const WEALTH_KIND_KEYS = Object.keys(WEALTH_KINDS) as [WealthKind, ...WealthKind[]];

export const toWealthKind = (v: string): WealthKind =>
  WEALTH_KIND_KEYS.find((k) => k === v) ?? "bezit";

export interface Balance {
  id: number;
  day: DayKey;
  /** For a debt: what is still owed, as a positive number. */
  amount: number;
}

export interface Flow {
  day: DayKey;
  amount: number;
  /** Entered after that same day's balance was, so not in it yet. */
  late?: boolean;
}

export interface WealthAccount {
  id: number;
  name: string;
  kind: WealthKind;
  /** Set when this account follows the budget: counted from after this day. */
  linkedFrom: DayKey | null;
  incomeDay: number | null;
  costsDay: number | null;
  /** Percent it gains or loses a year by itself, e.g. -15 for a motorcycle. */
  yearlyChange?: number | null;
  /** Oldest first. */
  balances: Balance[];
  /** What came in (positive) or went out by itself, in any order. */
  flows: Flow[];
}

/** Whether something isn't in the balance of `start` yet. */
export const movedAfter = (f: Flow, start: DayKey) => f.day > start || (f.day === start && f.late === true);

/** What moved after the balance in force on a day, up to and including that day. */
export function flowsSince(account: WealthAccount, day: DayKey): number {
  const start = balanceOn(account, day)?.day;
  if (!start) return 0;
  return account.flows.reduce((t, f) => (movedAfter(f, start) && f.day <= day ? t + f.amount : t), 0);
}

/** The balance in force on a day: the last one entered on or before it. */
export function balanceOn(account: WealthAccount, day: DayKey): Balance | null {
  let found: Balance | null = null;
  for (const b of account.balances) {
    if (b.day > day) break;
    found = b;
  }
  return found;
}

/**
 * What an account adds to the total on a day; a debt takes away. That's the
 * last balance filled in plus what moved since. Money going to a debt pays it
 * off, so it counts the same way there, down to nothing left.
 */
export function worthOn(account: WealthAccount, day: DayKey): number {
  const balance = balanceOn(account, day);
  const amount = balance ? balance.amount * drift(account, balance.day, day) : 0;
  const moved = flowsSince(account, day);
  const worth = account.kind === "schuld" ? Math.min(0, moved - amount) : amount + moved;
  return Math.round(worth * 100) / 100 + 0;
}

/** What the yearly change makes of one euro between two days. */
function drift(account: WealthAccount, from: DayKey, to: DayKey): number {
  if (!account.yearlyChange) return 1;
  const years = (Date.parse(to) - Date.parse(from)) / (365.25 * 86400000);
  return (1 + account.yearlyChange / 100) ** years;
}

/** Kinds whose value can change by itself, without money moving. */
export const canDrift = (kind: WealthKind) =>
  kind === "woning" || kind === "voertuig" || kind === "bezit";

/** The first day any of the accounts has a balance. */
export function firstBalanceDay(accounts: WealthAccount[]): DayKey | null {
  const days = accounts.flatMap((a) => (a.balances[0] ? [a.balances[0].day] : []));
  return days.length > 0 ? days.sort()[0] : null;
}

/** Totals per kind on a day, zero ones left out, for a chart tooltip. */
export function partsOn(accounts: WealthAccount[], day: DayKey): { label: string; amount: number }[] {
  return WEALTH_KIND_KEYS.map((kind) => ({
    label: WEALTH_KINDS[kind],
    amount: accounts.filter((a) => a.kind === kind).reduce((t, a) => t + worthOn(a, day), 0),
  })).filter((p) => Math.abs(p.amount) > 0.005);
}

/**
 * A balance as typed. Unlike a single expense these are often in the
 * thousands, so "15.000" is fifteen thousand, not fifteen; "1.234,56",
 * "1234.56" and "-20" work too. Null when it isn't a number.
 */
export function parseBalance(text: string): number | null {
  const s = text.replace(/[\s€]/g, "").replace(/^−/, "-");
  const plain = s.includes(",")
    ? s.replace(/\./g, "").replace(",", ".")
    : /^-?\d{1,3}(\.\d{3})+$/.test(s)
      ? s.replace(/\./g, "")
      : s;
  return /^-?\d+(\.\d+)?$/.test(plain) ? Number(plain) : null;
}
