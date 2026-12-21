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

async function getJson(url: string): Promise<unknown> {
  try {
    const res = await fetch(url, {
      headers: UA,
      next: { revalidate: TTL },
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

/** How many units of `currency` one euro buys (GBp is pence). */
export async function perEuro(currency: string): Promise<number | null> {
  if (currency === "EUR") return 1;
  if (currency === "GBp" || currency === "GBX") {
    const gbp = await perEuro("GBP");
    return gbp === null ? null : gbp * 100;
  }
  const q = await fetchQuote(`EUR${currency.toUpperCase()}=X`);
  return q?.price ?? null;
}

export interface Priced extends Quote {
  /** The price in euro. */
  eur: number;
  manual: boolean;
}

/**
 * Prices for these shares, in euro. Looks up (and remembers) the symbol of a
 * share the first time; a missing price simply leaves the share out.
 */
export async function loadPrices(
  userId: number,
  assets: { assetId: string; name: string; currency: string | null; lastPrice: number | null }[],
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

  const quotes = await Promise.all(symbols.map((s) => (s ? fetchQuote(s) : null)));
  const rates = new Map<string, number | null>();
  for (const c of new Set(quotes.flatMap((q) => (q ? [q.currency] : [])))) {
    rates.set(c, await perEuro(c));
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
