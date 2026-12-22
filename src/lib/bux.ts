/**
 * Reads the transaction history CSV that the BUX app exports ("Transaction
 * history" → CSV). Pure: no database, so it can be tested on a file directly.
 *
 * The export has one row per money or share movement. A trade is two rows:
 * the shares (ASSET_TRADE_BUY / _SELL, in the share's currency) and the cash
 * (CASH_DEBIT / CASH_CREDIT, always in euro). Cash rows carry the share id
 * and quantity too, so the overview only needs the cash rows plus the share
 * deposits from stock splits and spin-offs (ASSET_DEPOSIT).
 */

export interface InvestmentRow {
  /** "2024-10-21 06:04:16.379" — local Belgian time, as BUX writes it. */
  time: string;
  /** deposits, trades, dividends, fees, tax, interest, corporate_actions, others */
  category: string;
  /** "Buy Trade", "Cash Dividend", "Tob", "Subscription Fee", … */
  type: string;
  /** CASH_CREDIT, CASH_DEBIT, ASSET_TRADE_BUY, ASSET_TRADE_SELL, ASSET_DEPOSIT */
  transfer: string;
  /** Signed: money out of the account is negative. */
  amount: number;
  currency: string;
  cashBalance: number | null;
  assetId: string | null;
  assetName: string | null;
  quantity: number | null;
  price: number | null;
  assetCurrency: string | null;
  /** BUX's own profit or loss on a sale, in euro. */
  profitLoss: number | null;
  description: string | null;
  /** Filled in from an automatic deposit, not from an import. */
  estimated?: boolean;
}

const COLUMNS = {
  time: "Transaction Time (CET)",
  category: "Transaction Category",
  type: "Transaction Type",
  transfer: "Transfer Type",
  amount: "Transaction Amount",
  currency: "Transaction Currency",
  cashBalance: "Cash Balance Amount",
  assetId: "Asset Id",
  assetName: "Asset Name",
  quantity: "Asset Quantity",
  price: "Asset Price",
  assetCurrency: "Asset Currency",
  profitLoss: "Profit And Loss Amount",
  description: "Transaction Description",
} as const;

/** RFC 4180 CSV: quoted fields may hold commas, quotes ("") and newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== "")) rows.push(row);
  return rows;
}

const num = (s: string | undefined) => {
  if (s === undefined || s.trim() === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const str = (s: string | undefined) => (s === undefined || s.trim() === "" ? null : s.trim());

export type BuxParse =
  | { ok: true; rows: InvestmentRow[]; skipped: number }
  | { ok: false; error: string };

export function parseBux(text: string): BuxParse {
  const table = parseCsv(text);
  if (table.length === 0) return { ok: false, error: "Het bestand is leeg." };
  const header = table[0].map((h) => h.trim());
  const at = Object.fromEntries(
    Object.entries(COLUMNS).map(([k, name]) => [k, header.indexOf(name)]),
  ) as Record<keyof typeof COLUMNS, number>;
  const required = ["time", "category", "type", "transfer", "amount", "currency"] as const;
  if (required.some((k) => at[k] < 0)) {
    return {
      ok: false,
      error: "Dit lijkt geen BUX-export: kolommen zoals “Transaction Time (CET)” ontbreken.",
    };
  }

  const rows: InvestmentRow[] = [];
  let skipped = 0;
  for (const cells of table.slice(1)) {
    const get = (k: keyof typeof COLUMNS) => (at[k] < 0 ? undefined : cells[at[k]]);
    const time = str(get("time"));
    const amount = num(get("amount"));
    if (!time || !/^\d{4}-\d{2}-\d{2}/.test(time) || amount === null) {
      skipped++;
      continue;
    }
    rows.push({
      // Milliseconds are plenty; BUX writes microseconds.
      time: time.replace(/(\.\d{3})\d*$/, "$1"),
      category: str(get("category")) ?? "",
      type: str(get("type")) ?? "",
      transfer: str(get("transfer")) ?? "",
      amount,
      currency: str(get("currency")) ?? "EUR",
      cashBalance: num(get("cashBalance")),
      assetId: str(get("assetId")),
      assetName: str(get("assetName")),
      quantity: num(get("quantity")),
      price: num(get("price")),
      assetCurrency: str(get("assetCurrency")),
      profitLoss: num(get("profitLoss")),
      description: str(get("description")),
    });
  }
  return { ok: true, rows, skipped };
}

/**
 * What makes a row the same row in a later export: the moment (to the
 * millisecond), what moved and how much. Importing an export again, or a
 * newer one that overlaps, then only adds what's new.
 */
export const rowKey = (r: InvestmentRow) =>
  [r.time, r.transfer, r.type, r.amount, r.assetId ?? ""].join("|");
