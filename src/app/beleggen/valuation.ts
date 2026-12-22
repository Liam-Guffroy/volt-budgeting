import type { InvestmentRow } from "@/lib/bux";
import { buildPortfolio, isCash, kindOf, type Portfolio, type Position } from "@/lib/portfolio";
import { fetchSeries, loadPrices, symbolsFor, type PriceSeries, type Priced } from "@/lib/quotes";

/** The day after a day key. */
export const nextDay = (day: string) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
export const previousDay = (day: string) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/**
 * The days a chart from `start` to `end` has a point for: every day up to
 * about a year, else one a week, always ending on `end`.
 */
export function sampleDays(start: string, end: string): string[] {
  const step = (Date.parse(end) - Date.parse(start)) / 86400000 > 400 ? 7 : 1;
  const days: string[] = [];
  for (let d = start; d < end; ) {
    days.push(d);
    for (let i = 0; i < step; i++) d = nextDay(d);
  }
  days.push(end);
  return days;
}

export interface Holding extends Position {
  price: Priced | null;
  /** In euro; from the price, else the last trade, else the cost. */
  value: number;
  /** Where `value` came from. */
  source: "koers" | "laatste transactie" | "kostprijs";
}

export interface Valuation {
  /** The account as it was at the end of `day` (or now). */
  state: Portfolio;
  holdings: Holding[];
  holdingsValue: number;
  cash: number;
  /** Shares and funds plus cash: what BUX calls the account value. */
  total: number;
  /** Unix seconds of the newest price used. */
  priceTime: number | null;
}

/**
 * What the account held at the end of `day` — or right now when `day` is
 * null — and what that was worth: closing prices of that day, live prices now.
 */
export async function valueAt(
  userId: number,
  rows: InvestmentRow[],
  day: string | null,
): Promise<Valuation> {
  const cutoff = day ? nextDay(day) : null;
  const state = buildPortfolio(cutoff ? rows.filter((r) => r.time < cutoff) : rows);
  const open = state.positions.filter((x) => x.open);
  const prices = await loadPrices(
    userId,
    open.map((x) => ({
      assetId: x.assetId,
      name: x.name,
      currency: x.currency,
      lastPrice: x.lastPrice,
    })),
    day,
  );
  const holdings: Holding[] = open.map((x) => {
    const price = prices.get(x.assetId) ?? null;
    if (price) return { ...x, price, value: price.eur * x.quantity, source: "koers" };
    if (x.lastEur) return { ...x, price, value: x.lastEur * x.quantity, source: "laatste transactie" };
    return { ...x, price, value: x.cost, source: "kostprijs" };
  });
  const holdingsValue = holdings.reduce((t, h) => t + h.value, 0);
  const cash = state.cash ?? 0;
  const times = [...prices.values()].map((q) => q.time).filter((t) => t > 0);
  return {
    state,
    holdings,
    holdingsValue,
    cash,
    total: holdingsValue + cash,
    priceTime: times.length > 0 ? Math.max(...times) : null,
  };
}

/**
 * Return over a period with money going in and out along the way (Modified
 * Dietz): the result divided by the starting value plus each deposit weighted
 * by how much of the period it was there for.
 */
export function periodReturn(
  startValue: number,
  result: number,
  deposits: { time: string; amount: number }[],
  from: string,
  to: string,
): number | null {
  const t0 = Date.parse(`${from.slice(0, 10)}T00:00:00Z`);
  const t1 = Date.parse(`${to.slice(0, 10)}T00:00:00Z`) + 86400000;
  const span = t1 - t0;
  if (!(span > 0)) return null;
  const weighted = deposits.reduce((t, d) => {
    const at = Date.parse(`${d.time.slice(0, 10)}T00:00:00Z`);
    return t + d.amount * Math.max(0, Math.min(1, (t1 - at) / span));
  }, 0);
  const base = startValue + weighted;
  return base > 0 ? result / base : null;
}

export interface ValuePoint {
  day: string;
  /** Shares and funds at that day's close, plus cash. */
  value: number;
  /** Money put in: the value at the start of the period plus deposits since. */
  invested: number;
}

/**
 * The account's value over a period, for the chart: a point per day (periods
 * up to about a year) or per week. Share counts and cash come from the
 * transactions, prices from Yahoo's history; a share without a price counts
 * at its last BUX trade price.
 */
export async function valueSeries(
  userId: number,
  rows: InvestmentRow[],
  from: string | null,
  to: string | null,
  today: string,
): Promise<{ total: ValuePoint[]; perAsset: Map<string, ValuePoint[]> }> {
  if (rows.length === 0) return { total: [], perAsset: new Map() };
  const sorted = [...rows].sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
  const first = sorted[0].time.slice(0, 10);
  const startDay = from ? previousDay(from) : first;
  const endDay = to ?? today;
  const days = sampleDays(startDay, endDay);

  // Walk the transactions once, taking a snapshot at the end of each day.
  const qty = new Map<string, number>();
  const lastEur = new Map<string, number>();
  // Per share: euro put in by buying minus euro taken out by selling.
  const netBought = new Map<string, number>();
  let cash = 0;
  let deposits = 0;
  let i = 0;
  const snaps = days.map((day) => {
    const cutoff = nextDay(day);
    for (; i < sorted.length && sorted[i].time < cutoff; i++) {
      const r = sorted[i];
      if (r.transfer === "ASSET_DEPOSIT" && r.assetId && r.quantity) {
        qty.set(r.assetId, (qty.get(r.assetId) ?? 0) + r.quantity);
        continue;
      }
      if (!isCash(r)) continue;
      if (r.cashBalance !== null) cash = r.cashBalance;
      const kind = kindOf(r);
      if (kind === "deposit" || kind === "withdrawal") deposits += r.amount;
      if ((kind === "buy" || kind === "sell") && r.assetId && r.quantity) {
        const q = (qty.get(r.assetId) ?? 0) + (kind === "buy" ? r.quantity : -r.quantity);
        qty.set(r.assetId, q < 1e-6 ? 0 : q);
        lastEur.set(r.assetId, Math.abs(r.amount) / r.quantity);
        netBought.set(r.assetId, (netBought.get(r.assetId) ?? 0) - r.amount);
      }
    }
    return {
      day,
      cash,
      deposits,
      held: [...qty.entries()].filter(([, q]) => q > 1e-6),
      lastEur: new Map(lastEur),
      netBought: new Map(netBought),
    };
  });

  // Prices for every share held at some point in the period.
  const held = new Set(snaps.flatMap((s) => s.held.map(([id]) => id)));
  const info = buildPortfolio(sorted).positions.filter((p) => held.has(p.assetId));
  const symbols = await symbolsFor(
    userId,
    info.map((p) => ({ assetId: p.assetId, name: p.name, currency: p.currency, lastPrice: p.lastPrice })),
  );
  // Always daily prices, even when the chart takes a point per week: a weekly
  // bar that straddles a split mixes before and after, which made spikes.
  const interval = "1d";
  const series = new Map(
    await Promise.all(
      [...symbols.entries()].map(
        async ([id, sym]) => [id, await fetchSeries(sym, startDay, interval)] as const,
      ),
    ),
  );
  const currencies = new Set(
    [...series.values()].flatMap((s) => (s && s.currency !== "EUR" ? [s.currency] : [])),
  );
  const fx = new Map(
    await Promise.all(
      [...currencies].map(async (c) => {
        const pence = c === "GBp" || c === "GBX";
        const code = pence ? "GBP" : c.toUpperCase();
        const rate = await fetchSeries(`EUR${code}=X`, startDay, interval);
        return [c, { series: rate, scale: pence ? 100 : 1 }] as const;
      }),
    ),
  );
  const at = (s: PriceSeries | null | undefined, endUnix: number) => {
    if (!s) return null;
    let found: number | null = null;
    for (const p of s.points) {
      if (p.t >= endUnix) break;
      found = p.price;
    }
    return found;
  };

  const baseline = from ? null : 0;
  let startValue = 0;
  const perAsset = new Map<string, ValuePoint[]>();
  const assetStart = new Map<string, number>();
  const total = snaps.map((s, k) => {
    const endUnix = Date.parse(`${nextDay(s.day)}T00:00:00Z`) / 1000;
    let value = s.cash;
    const heldNow = new Map(s.held);
    // Every share held at some point in the period gets a point each day from
    // its first one on (0 once sold), so its line can be drawn on its own.
    for (const id of held) {
      const q = heldNow.get(id) ?? 0;
      if (!perAsset.has(id) && q === 0) continue;
      const ser = series.get(id);
      const price = at(ser, endUnix);
      let eur: number | null = null;
      if (price !== null && ser) {
        if (ser.currency === "EUR") eur = price;
        else {
          const f = fx.get(ser.currency);
          const rate = at(f?.series, endUnix);
          if (rate) eur = price / (rate * (f?.scale ?? 1));
        }
      }
      const worth = q * (eur ?? s.lastEur.get(id) ?? 0);
      value += worth;
      if (!perAsset.has(id)) {
        perAsset.set(id, []);
        // Money put in counts from here: in a period, the value at the start
        // is the first "put in"; later, what was bought since its first day.
        assetStart.set(
          id,
          k === 0
            ? from
              ? worth - (s.netBought.get(id) ?? 0)
              : 0
            : -(snaps[k - 1].netBought.get(id) ?? 0),
        );
      }
      perAsset.get(id)!.push({
        day: s.day,
        value: worth,
        invested: (assetStart.get(id) ?? 0) + (s.netBought.get(id) ?? 0),
      });
    }
    if (k === 0) startValue = value;
    const invested = baseline === null ? startValue + (s.deposits - snaps[0].deposits) : s.deposits;
    return { day: s.day, value, invested };
  });
  return { total, perAsset };
}
