import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { wealthMovements } from "@/db/schema";
import type { InvestmentRow } from "@/lib/bux";
import { todayKey } from "@/lib/month";
import { buildPortfolio, kindOf } from "@/lib/portfolio";
import { loadPrices } from "@/lib/quotes";
import { addMonths } from "@/lib/reserve";
import { addDays, notYetDeposited, tradingDay, type SplitPart } from "@/lib/wealth-rules";

/** The Belgian stock exchange tax rates; which one applies depends on the fund. */
const TOB_RATES = [0.0012, 0.0035, 0.0132];
const cents = (v: number) => Math.round(v * 100) / 100;
const dayOf = (r: InvestmentRow) => r.time.slice(0, 10);

/** The tax rate on a share, read off the last time it was bought. */
export function tobRate(rows: InvestmentRow[], assetId: string): number {
  for (let i = rows.length - 1; i >= 0; i--) {
    const buy = rows[i];
    if (buy.assetId !== assetId || buy.transfer !== "CASH_DEBIT" || kindOf(buy) !== "buy") continue;
    const same = rows.filter((r) => r.assetId === assetId && dayOf(r) === dayOf(buy));
    const tax = same.filter((r) => kindOf(r) === "tax").reduce((t, r) => t - r.amount, 0);
    const paid = same
      .filter((r) => r.transfer.startsWith("CASH") && r.category === "trades")
      .reduce((t, r) => t + Math.abs(r.amount), 0);
    if (tax <= 0 || paid <= 0) continue;
    const rate = tax / paid;
    return TOB_RATES.reduce((a, b) => (Math.abs(b - rate) < Math.abs(a - rate) ? b : a));
  }
  return 0.0035;
}

/** What the BUX investment plan bought last time: the start for a new split. */
export function lastPlan(rows: InvestmentRow[]): SplitPart[] {
  const deposit = rows.findLast((r) => r.type === "Payment Deposit" && r.amount > 0);
  if (!deposit) return [];
  const from = dayOf(deposit);
  const until = addDays(from, 4);
  const near = rows.filter((r) => dayOf(r) >= from && dayOf(r) <= until && r.assetId);
  // The plan buys without a trading fee; a buy with one was by hand.
  const byHand = new Set(near.filter((r) => kindOf(r) === "fee").map((r) => r.assetId));
  const parts = new Map<string, SplitPart>();
  for (const r of near) {
    if (r.transfer !== "CASH_DEBIT" || kindOf(r) !== "buy" || !r.assetId || byHand.has(r.assetId)) continue;
    const p = parts.get(r.assetId) ?? { assetId: r.assetId, name: r.assetName ?? r.assetId, amount: 0 };
    p.amount = cents(p.amount - r.amount);
    parts.set(r.assetId, p);
  }
  return [...parts.values()];
}

export interface Planned {
  /** The imported rows with the estimated ones after them. */
  rows: InvestmentRow[];
  /** How many automatic deposits are in there as an estimate. */
  estimated: number;
}

/**
 * Fill in what the automatic BUX deposits did since the last import: the
 * deposit, the shares at that day's closing price, the tax, and the monthly
 * subscription. Nothing is stored. As soon as an import holds the deposit
 * itself, or reaches past its day, the estimate for it is gone.
 */
export async function withPlanned(userId: number, rows: InvestmentRow[]): Promise<Planned> {
  if (rows.length === 0) return { rows, estimated: 0 };
  const today = todayKey();
  const lastDay = dayOf(rows[rows.length - 1]);
  const planned = await db
    .select()
    .from(wealthMovements)
    .where(and(eq(wealthMovements.userId, userId), eq(wealthMovements.toBux, true)))
    .orderBy(asc(wealthMovements.day));
  const deposits = rows
    .filter((r) => kindOf(r) === "deposit" && r.transfer.startsWith("CASH"))
    .map((r) => ({ day: dayOf(r), amount: r.amount }));
  const moves = notYetDeposited(
    planned.map((m) => ({ ...m, amount: Number(m.amount) })),
    deposits,
  ).filter((m) => tradingDay(m.day) > lastDay);
  if (moves.length === 0) return { rows, estimated: 0 };

  const state = buildPortfolio(rows);
  const known = new Map(state.positions.map((p) => [p.assetId, p]));
  const make = (day: string, time: string, r: Partial<InvestmentRow> & { amount: number }): InvestmentRow => ({
    time: `${day} ${time}`,
    category: "",
    type: "",
    transfer: r.amount < 0 ? "CASH_DEBIT" : "CASH_CREDIT",
    currency: "EUR",
    cashBalance: null,
    assetId: null,
    assetName: null,
    quantity: null,
    price: null,
    assetCurrency: null,
    profitLoss: null,
    description: null,
    estimated: true,
    ...r,
  });

  const extra: InvestmentRow[] = [];
  await Promise.all(
    moves.map(async (m) => {
      // Never before the last real row: rows have to stay in time order.
      const paidOn = m.day > lastDay ? m.day : addDays(lastDay, 1);
      if (paidOn > today) return;
      extra.push(make(paidOn, "12:00:00.000", { category: "deposits", type: "Payment Deposit", amount: m.amount }));
      const day = tradingDay(m.day);
      const parts = (m.split ?? []).filter((p) => p.amount > 0 && known.has(p.assetId));
      if (day > today || parts.length === 0) return;
      const prices = await loadPrices(
        userId,
        parts.map((p) => {
          const pos = known.get(p.assetId)!;
          return { assetId: p.assetId, name: pos.name, currency: pos.currency, lastPrice: pos.lastPrice };
        }),
        day === today ? null : day,
      );
      for (const p of parts) {
        const pos = known.get(p.assetId)!;
        const price = prices.get(p.assetId);
        const eur = price?.eur ?? pos.lastEur;
        if (!eur) continue; // no price at all: the money simply stays cash
        const asset = { assetId: p.assetId, assetName: pos.name };
        extra.push(
          make(day, "12:00:01.000", {
            ...asset,
            category: "trades",
            type: "Buy Trade",
            amount: -p.amount,
            quantity: p.amount / eur,
            price: price && price.currency === pos.currency ? price.price : null,
            assetCurrency: pos.currency,
          }),
          make(day, "12:00:02.000", {
            ...asset,
            category: "tax",
            type: "Tob",
            amount: -cents(p.amount * tobRate(rows, p.assetId)),
          }),
        );
      }
    }),
  );

  const fee = rows.findLast((r) => r.type === "Subscription Fee");
  if (fee && addDays(dayOf(fee), 62) >= lastDay) {
    for (let k = 1; ; k++) {
      const day = addMonths(dayOf(fee), k);
      if (day > today) break;
      if (day > lastDay) {
        extra.push(make(day, "06:00:00.000", { category: "fees", type: "Subscription Fee", amount: fee.amount }));
      }
    }
  }

  extra.sort((a, b) => a.time.localeCompare(b.time));
  let cash = state.cash ?? 0;
  for (const r of extra) r.cashBalance = cash = cents(cash + r.amount);
  return { rows: [...rows, ...extra], estimated: moves.length };
}
