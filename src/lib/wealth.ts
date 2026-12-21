import type { DayKey } from "./month";

/** Kinds of accounts and possessions on /vermogen, in the order they're listed. */
export const WEALTH_KINDS = {
  zicht: "Zichtrekening",
  spaar: "Spaarrekening",
  cash: "Cash",
  pensioen: "Pensioensparen",
  belegging: "Andere belegging",
  woning: "Woning of grond",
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

export interface WealthAccount {
  id: number;
  name: string;
  kind: WealthKind;
  /** Oldest first. */
  balances: Balance[];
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

/** What an account adds to the total on a day; a debt takes away. */
export function worthOn(account: WealthAccount, day: DayKey): number {
  const amount = balanceOn(account, day)?.amount ?? 0;
  return account.kind === "schuld" ? -amount : amount;
}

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
