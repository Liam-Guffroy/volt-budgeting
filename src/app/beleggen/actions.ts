"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { investmentRows } from "@/db/schema";
import { parseBux, rowKey } from "@/lib/bux";
import { fetchQuote, saveSymbol } from "@/lib/quotes";
import { requireUser } from "@/lib/session";

export interface ImportState {
  error?: string;
  /** "412 nieuwe transacties, 572 stonden er al." */
  message?: string;
  ok?: boolean;
}

const MAX_BYTES = 8 * 1024 * 1024;

/** Import a BUX transaction export; rows already imported are skipped. */
export async function importBux(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const userId = await requireUser();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Kies eerst een CSV-bestand." };
  if (file.size > MAX_BYTES) return { error: "Dat bestand is te groot (meer dan 8 MB)." };

  const parsed = parseBux(await file.text());
  if (!parsed.ok) return { error: parsed.error };
  if (parsed.rows.length === 0) return { error: "Er staan geen transacties in dit bestand." };

  const values = parsed.rows.map((r) => ({
    userId,
    rowKey: rowKey(r),
    occurredAt: r.time,
    category: r.category,
    type: r.type,
    transfer: r.transfer,
    amount: String(r.amount),
    currency: r.currency,
    cashBalance: r.cashBalance === null ? null : String(r.cashBalance),
    assetId: r.assetId,
    assetName: r.assetName,
    quantity: r.quantity === null ? null : String(r.quantity),
    price: r.price === null ? null : String(r.price),
    assetCurrency: r.assetCurrency,
    profitLoss: r.profitLoss === null ? null : String(r.profitLoss),
    description: r.description,
  }));

  let added = 0;
  for (let i = 0; i < values.length; i += 500) {
    const inserted = await db
      .insert(investmentRows)
      .values(values.slice(i, i + 500))
      .onConflictDoNothing({ target: [investmentRows.userId, investmentRows.rowKey] })
      .returning({ id: investmentRows.id });
    added += inserted.length;
  }
  const known = values.length - added;

  revalidatePath("/beleggen");
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return {
    ok: true,
    message:
      added === 0
        ? `Niets nieuws: alle ${values.length} transacties stonden er al.`
        : `${plural(added, "nieuwe transactie", "nieuwe transacties")} ingelezen` +
          (known > 0 ? `, ${known} stonden er al.` : "."),
  };
}

/** Remove every imported investment row of this account. */
export async function clearInvestments(): Promise<void> {
  const userId = await requireUser();
  await db.delete(investmentRows).where(eq(investmentRows.userId, userId));
  revalidatePath("/beleggen");
}

export interface SymbolState {
  error?: string;
  ok?: boolean;
}

/** Price a share from a Yahoo Finance symbol of your choice (empty: automatic). */
export async function setSymbol(_prev: SymbolState, formData: FormData): Promise<SymbolState> {
  const userId = await requireUser();
  const assetId = String(formData.get("assetId") ?? "").trim();
  const symbol = String(formData.get("symbol") ?? "").trim().toUpperCase();
  if (!assetId) return { error: "Onbekend aandeel." };
  if (symbol === "") {
    await saveSymbol(userId, assetId, null);
  } else {
    if (!/^[A-Z0-9.^=-]{1,20}$/.test(symbol)) return { error: "Dat is geen geldige ticker." };
    const quote = await fetchQuote(symbol);
    if (!quote) return { error: `Geen koers gevonden voor ${symbol}.` };
    await saveSymbol(userId, assetId, quote.symbol);
  }
  revalidatePath("/beleggen");
  return { ok: true };
}
