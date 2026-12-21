import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { assetSymbols } from "@/db/schema";

/**
 * Current prices for /beleggen from Yahoo Finance's public chart and search
 * endpoints (no key; prices can be up to ~15 minutes late). Only share
 * identifiers (ISINs, tickers) are sent — nothing about the account.
 * Responses are cached for 15 minutes by Next's fetch cache.
 */

const UA = { "User-Agent": "Mozilla/5.0 (compatible; Volt personal budget app)" };
const TTL = 900;
const RETRY_MISSING_MS = 24 * 60 * 60 * 1000;

export interface Quote {
  symbol: string;
  price: number;
  currency: string;
  exchange: string;
  /** Unix seconds of the price. */
  time: number;
}

async function getJson(url: string, revalidate = TTL): Promise<unknown> {
  try {
    const res = await fetch(url, {
      headers: UA,
      next: { revalidate },
      signal: AbortSignal.timeout(6000),
    });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function fetchQuote(symbol: string): Promise<Quote | null> {
  const data = (await getJson(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`,
  )) as { chart?: { result?: { meta?: Record<string, unknown> }[] } } | null;
  const m = data?.chart?.result?.[0]?.meta;
  if (!m || typeof m.regularMarketPrice !== "number" || typeof m.currency !== "string") return null;
  return {
    symbol: String(m.symbol ?? symbol),
    price: m.regularMarketPrice,
    currency: m.currency,
    exchange: String(m.fullExchangeName ?? m.exchangeName ?? ""),
    time: typeof m.regularMarketTime === "number" ? m.regularMarketTime : 0,
  };
}

const DAY = 86400;
/** Seconds since 1970 at midnight UTC of a day key. */
const unix = (day: string) => Date.parse(`${day}T00:00:00Z`) / 1000;

/**
 * The closing price on a day (or the last trading day before it), for the
 * start or end of a period. Past prices don't change: cached for a week.
 */
export async function fetchCloseOn(symbol: string, day: string): Promise<Quote | null> {
  const end = unix(day) + DAY;
  const data = (await getJson(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${end - 14 * DAY}&period2=${end}&interval=1d`,
    7 * DAY,
  )) as {
    chart?: {
      result?: {
        meta?: Record<string, unknown>;
        timestamp?: number[];
        indicators?: { quote?: { close?: (number | null)[] }[] };
      }[];
    };
  } | null;
  const r = data?.chart?.result?.[0];
  const times = r?.timestamp ?? [];
  const closes = r?.indicators?.quote?.[0]?.close ?? [];
  if (!r?.meta || typeof r.meta.currency !== "string") return null;
  for (let i = times.length - 1; i >= 0; i--) {
    const c = closes[i];
    if (times[i] < end && typeof c === "number") {
      return {
        symbol: String(r.meta.symbol ?? symbol),
        // Yahoo scales old prices down for later splits; BUX's share counts
        // from back then are the real ones, so undo that.
        price: c * (await splitsSince(symbol, end)),
        currency: r.meta.currency,
        exchange: String(r.meta.fullExchangeName ?? r.meta.exchangeName ?? ""),
        time: times[i],
      };
    }
  }
  return null;
}

/** How many shares one share became through splits after `since` (unix s). */
async function splitsSince(symbol: string, since: number): Promise<number> {
  const data = (await getJson(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${since}&period2=${Math.floor(Date.now() / 1000)}&interval=3mo&events=split`,
    DAY,
  )) as {
    chart?: {
      result?: {
        events?: { splits?: Record<string, { date: number; numerator: number; denominator: number }> };
      }[];
    };
  } | null;
  const splits = Object.values(data?.chart?.result?.[0]?.events?.splits ?? {});
  return splits
    .filter((x) => x.date >= since && x.numerator > 0 && x.denominator > 0)
    .reduce((f, x) => f * (x.numerator / x.denominator), 1);
}

async function search(query: string): Promise<string[]> {
  const data = (await getJson(
    `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=8&newsCount=0`,
  )) as { quotes?: { symbol?: string; quoteType?: string }[] } | null;
  return (data?.quotes ?? [])
    .filter((q) => q.symbol && (q.quoteType === "EQUITY" || q.quoteType === "ETF"))
    .map((q) => q.symbol!);
}

/** European exchanges BUX trades on, in order of preference. */
const SUFFIXES = ["AS", "DE", "PA", "BR", "MI", "F", "SG"];

/**
 * Find the listing that prices this share: by ISIN, else by name; then the
 * same ticker on other exchanges. Prefers BUX's own currency for the share,
 * then the price closest to the last one BUX traded at.
 */
export async function resolveSymbol(asset: {
  assetId: string;
  name: string;
  currency: string | null;
  lastPrice: number | null;
}): Promise<string | null> {
  let found = await search(asset.assetId);
  if (found.length === 0) {
    // "Alphabet A", "Alibaba ADR", "Moneygram - Merged": search the company.
    const company = asset.name
      .replace(/\s*-.*$/, "")
      .replace(/\s+(A|B|C|ADR)$/i, "")
      .replace(/\.com$/i, "");
    found = await search(company);
  }
  if (found.length === 0) return null;
  const bases = [...new Set(found.map((s) => s.split(".")[0]))].slice(0, 2);
  const candidates = [
    ...new Set([...found, ...bases.flatMap((b) => [b, ...SUFFIXES.map((x) => `${b}.${x}`)])]),
  ];
  const quotes = (await Promise.all(candidates.map(fetchQuote))).filter(
    (q): q is Quote => q !== null,
  );
  if (quotes.length === 0) return null;
  const score = (q: Quote) =>
    (q.currency === asset.currency ? 0 : 10) +
    (asset.lastPrice && q.currency === asset.currency
      ? Math.min(Math.abs(q.price / asset.lastPrice - 1), 5)
      : 0) +
    candidates.indexOf(q.symbol) * 0.001;
  quotes.sort((a, b) => score(a) - score(b));
  return quotes[0].symbol;
}

/** How many units of `currency` one euro buys (GBp is pence), now or on a day. */
export async function perEuro(currency: string, day?: string | null): Promise<number | null> {
  if (currency === "EUR") return 1;
  if (currency === "GBp" || currency === "GBX") {
    const gbp = await perEuro("GBP", day);
    return gbp === null ? null : gbp * 100;
  }
  const symbol = `EUR${currency.toUpperCase()}=X`;
  const q = day ? await fetchCloseOn(symbol, day) : await fetchQuote(symbol);
  return q?.price ?? null;
}

export interface Priced extends Quote {
  /** The price in euro. */
  eur: number;
  manual: boolean;
}

/**
 * Prices for these shares, in euro: live, or the close of `day`. Looks up
 * (and remembers) the symbol of a share the first time; a missing price
 * simply leaves the share out.
 */
export async function loadPrices(
  userId: number,
  assets: { assetId: string; name: string; currency: string | null; lastPrice: number | null }[],
  day: string | null = null,
): Promise<Map<string, Priced>> {
  const known = new Map(
    (await db.select().from(assetSymbols).where(eq(assetSymbols.userId, userId))).map((r) => [
      r.assetId,
      r,
    ]),
  );

  const symbols = await Promise.all(
    assets.map(async (a) => {
      const row = known.get(a.assetId);
      if (row?.symbol) return row.symbol;
      if (row && Date.now() - row.updatedAt.getTime() < RETRY_MISSING_MS) return null;
      const symbol = await resolveSymbol(a);
      await db
        .insert(assetSymbols)
        .values({ userId, assetId: a.assetId, symbol, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: [assetSymbols.userId, assetSymbols.assetId],
          set: { symbol, updatedAt: new Date() },
        });
      return symbol;
    }),
  );

  const quotes = await Promise.all(
    symbols.map((s) => (s ? (day ? fetchCloseOn(s, day) : fetchQuote(s)) : null)),
  );
  const rates = new Map<string, number | null>();
  for (const c of new Set(quotes.flatMap((q) => (q ? [q.currency] : [])))) {
    rates.set(c, await perEuro(c, day));
  }

  const out = new Map<string, Priced>();
  assets.forEach((a, i) => {
    const q = quotes[i];
    const rate = q ? rates.get(q.currency) : null;
    if (q && rate) {
      out.set(a.assetId, { ...q, eur: q.price / rate, manual: known.get(a.assetId)?.manual ?? false });
    }
  });
  return out;
}

/** Set (or with an empty symbol: forget) the symbol of a share by hand. */
export async function saveSymbol(userId: number, assetId: string, symbol: string | null) {
  if (symbol === null) {
    await db
      .delete(assetSymbols)
      .where(and(eq(assetSymbols.userId, userId), eq(assetSymbols.assetId, assetId)));
    return;
  }
  await db
    .insert(assetSymbols)
    .values({ userId, assetId, symbol, manual: true, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [assetSymbols.userId, assetSymbols.assetId],
      set: { symbol, manual: true, updatedAt: new Date() },
    });
}

export interface PriceSeries {
  currency: string;
  /** Closes in time order: unix seconds and the price as traded that day. */
  points: { t: number; price: number }[];
}

/**
 * Daily or weekly closes from `fromDay` to now, for the value-over-time chart.
 * Like fetchCloseOn, the split adjustment is undone, so each close is the
 * price per share as it was on that day.
 */
export async function fetchSeries(
  symbol: string,
  fromDay: string,
  interval: "1d" | "1wk",
): Promise<PriceSeries | null> {
  const start = unix(fromDay) - 14 * DAY;
  const data = (await getJson(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${start}&period2=${Math.floor(Date.now() / 1000)}&interval=${interval}&events=split`,
    3600,
  )) as {
    chart?: {
      result?: {
        meta?: Record<string, unknown>;
        timestamp?: number[];
        indicators?: { quote?: { close?: (number | null)[] }[] };
        events?: { splits?: Record<string, { date: number; numerator: number; denominator: number }> };
      }[];
    };
  } | null;
  const r = data?.chart?.result?.[0];
  if (!r?.meta || typeof r.meta.currency !== "string") return null;
  const times = r.timestamp ?? [];
  const closes = r.indicators?.quote?.[0]?.close ?? [];
  const splits = Object.values(r.events?.splits ?? {}).filter(
    (x) => x.numerator > 0 && x.denominator > 0,
  );
  const points: { t: number; price: number }[] = [];
  times.forEach((t, i) => {
    const c = closes[i];
    if (typeof c !== "number") return;
    const factor = splits
      .filter((x) => x.date > t)
      .reduce((f, x) => f * (x.numerator / x.denominator), 1);
    points.push({ t, price: c * factor });
  });
  return { currency: r.meta.currency, points };
}

/** Symbols for these shares (looked up and remembered like loadPrices does). */
export async function symbolsFor(
  userId: number,
  assets: { assetId: string; name: string; currency: string | null; lastPrice: number | null }[],
): Promise<Map<string, string>> {
  const known = new Map(
    (await db.select().from(assetSymbols).where(eq(assetSymbols.userId, userId))).map((r) => [
      r.assetId,
      r,
    ]),
  );
  const out = new Map<string, string>();
  await Promise.all(
    assets.map(async (a) => {
      const row = known.get(a.assetId);
      let symbol = row?.symbol ?? null;
      if (!row || (!row.symbol && Date.now() - row.updatedAt.getTime() >= RETRY_MISSING_MS)) {
        symbol = await resolveSymbol(a);
        await db
          .insert(assetSymbols)
          .values({ userId, assetId: a.assetId, symbol, updatedAt: new Date() })
          .onConflictDoUpdate({
            target: [assetSymbols.userId, assetSymbols.assetId],
            set: { symbol, updatedAt: new Date() },
          });
      }
      if (symbol) out.set(a.assetId, symbol);
    }),
  );
  return out;
}
