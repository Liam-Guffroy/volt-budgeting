import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { investmentRows } from "@/db/schema";
import type { InvestmentRow } from "@/lib/bux";

const n = (s: string | null) => (s === null ? null : Number(s));

/** This account's imported BUX transactions, oldest first. */
export async function loadInvestmentRows(userId: number): Promise<InvestmentRow[]> {
  const rows = await db
    .select()
    .from(investmentRows)
    .where(eq(investmentRows.userId, userId))
    .orderBy(asc(investmentRows.occurredAt));
  return rows.map((r) => ({
    time: r.occurredAt,
    category: r.category,
    type: r.type,
    transfer: r.transfer,
    amount: Number(r.amount),
    currency: r.currency,
    cashBalance: n(r.cashBalance),
    assetId: r.assetId,
    assetName: r.assetName,
    quantity: n(r.quantity),
    price: n(r.price),
    assetCurrency: r.assetCurrency,
    profitLoss: n(r.profitLoss),
    description: r.description,
  }));
}
