import type { InvestmentRow } from "@/lib/bux";
import { buildPortfolio, type Portfolio, type Position } from "@/lib/portfolio";
import { loadPrices, type Priced } from "@/lib/quotes";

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
