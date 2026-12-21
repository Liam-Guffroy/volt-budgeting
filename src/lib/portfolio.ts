import type { InvestmentRow } from "./bux";

/**
 * The overview of an investment account from its transactions (lib/bux.ts).
 * Pure. Everything in euro: BUX settles every cash movement in euro, so the
 * cash rows are the truth for money; share counts come from the same rows.
 *
 * Cost price is the average-cost method: a sale takes the average price of the
 * shares held at that moment out of the cost, the rest stays. Shares received
 * from a split or spin-off add to the count at no cost.
 */

export interface Position {
  assetId: string;
  name: string;
  quantity: number;
  /** What the shares still held cost, in euro. */
  cost: number;
  /** Total ever bought and sold, in euro. */
  bought: number;
  sold: number;
  /** BUX's own profit or loss on the sales, in euro. */
  realized: number;
  dividends: number;
  /** Beurstaks (TOB) paid on this share's trades. */
  tax: number;
  trades: number;
  firstDate: string;
  lastDate: string;
  /** The last trade price, in the share's own currency (not today's price). */
  lastPrice: number | null;
  currency: string | null;
  /** Euro per share at the last trade: a stand-in when no price is found. */
  lastEur: number | null;
  open: boolean;
}

export interface YearSummary {
  year: string;
  deposited: number;
  bought: number;
  sold: number;
  dividends: number;
  interest: number;
  costs: number;
}

export interface MonthDeposit {
  month: string;
  amount: number;
}

export interface Portfolio {
  deposited: number;
  withdrawn: number;
  bonus: number;
  dividends: number;
  interest: number;
  subscriptionFees: number;
  tradingFees: number;
  tax: number;
  /** Other cash from corporate actions (e.g. fractions of a spin-off sold). */
  otherIncome: number;
  realized: number;
  /** Cost of the shares still held. */
  openCost: number;
  cash: number | null;
  positions: Position[];
  years: YearSummary[];
  deposits: MonthDeposit[];
  firstDate: string | null;
  lastDate: string | null;
  rowCount: number;
}

/** Below this a position counts as sold out (fractions leave rounding dust). */
const DUST = 1e-6;

export const isCash = (r: InvestmentRow) => r.transfer === "CASH_CREDIT" || r.transfer === "CASH_DEBIT";

/** The kind of movement, for labels and filters. */
export type RowKind =
  | "deposit"
  | "withdrawal"
  | "buy"
  | "sell"
  | "dividend"
  | "interest"
  | "fee"
  | "tax"
  | "corporate"
  | "bonus"
  | "other";

export function kindOf(r: InvestmentRow): RowKind {
  switch (r.category) {
    case "deposits":
      return "deposit";
    case "withdrawals":
      return "withdrawal";
    case "trades":
      return r.type.toLowerCase().includes("sell") ? "sell" : "buy";
    case "dividends":
      return "dividend";
    case "interest":
      return "interest";
    case "fees":
      return "fee";
    case "tax":
      return "tax";
    case "corporate_actions":
      return "corporate";
    case "others":
      return r.type === "Promotional" ? "bonus" : "other";
    default:
      return r.amount < 0 && /withdraw/i.test(r.type) ? "withdrawal" : "other";
  }
}

/**
 * The rows worth listing: every cash movement once, plus shares that arrived
 * without cash (splits, spin-offs). The share side of a trade is left out — it
 * repeats the cash row.
 */
export const listed = (r: InvestmentRow) => isCash(r) || r.transfer === "ASSET_DEPOSIT";

export function buildPortfolio(input: InvestmentRow[]): Portfolio {
  const rows = [...input].sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
  const positions = new Map<string, Position>();
  const years = new Map<string, YearSummary>();
  const deposits = new Map<string, number>();
  const p: Portfolio = {
    deposited: 0,
    withdrawn: 0,
    bonus: 0,
    dividends: 0,
    interest: 0,
    subscriptionFees: 0,
    tradingFees: 0,
    tax: 0,
    otherIncome: 0,
    realized: 0,
    openCost: 0,
    cash: null,
    positions: [],
    years: [],
    deposits: [],
    firstDate: rows[0]?.time.slice(0, 10) ?? null,
    lastDate: rows.at(-1)?.time.slice(0, 10) ?? null,
    rowCount: rows.length,
  };

  const position = (r: InvestmentRow) => {
    const id = r.assetId!;
    let pos = positions.get(id);
    if (!pos) {
      pos = {
        assetId: id,
        name: r.assetName ?? id,
        quantity: 0,
        cost: 0,
        bought: 0,
        sold: 0,
        realized: 0,
        dividends: 0,
        tax: 0,
        trades: 0,
        firstDate: r.time.slice(0, 10),
        lastDate: r.time.slice(0, 10),
        lastPrice: null,
        currency: null,
        lastEur: null,
        open: false,
      };
      positions.set(id, pos);
    }
    return pos;
  };
  const year = (r: InvestmentRow) => {
    const y = r.time.slice(0, 4);
    let s = years.get(y);
    if (!s) {
      s = { year: y, deposited: 0, bought: 0, sold: 0, dividends: 0, interest: 0, costs: 0 };
      years.set(y, s);
    }
    return s;
  };

  for (const r of rows) {
    if (r.transfer === "ASSET_DEPOSIT" && r.assetId && r.quantity) {
      // A split or spin-off: more shares, no money.
      position(r).quantity += r.quantity;
      continue;
    }
    if (!isCash(r)) continue;
    if (r.cashBalance !== null) p.cash = r.cashBalance;
    const amount = r.amount;
    const y = year(r);

    switch (kindOf(r)) {
      case "deposit":
        p.deposited += amount;
        y.deposited += amount;
        {
          const m = r.time.slice(0, 7);
          deposits.set(m, (deposits.get(m) ?? 0) + amount);
        }
        break;
      case "withdrawal":
        p.withdrawn += -amount;
        y.deposited += amount;
        break;
      case "buy": {
        if (!r.assetId) break;
        const pos = position(r);
        const paid = -amount;
        pos.quantity += r.quantity ?? 0;
        pos.cost += paid;
        pos.bought += paid;
        pos.trades += 1;
        pos.lastDate = r.time.slice(0, 10);
        pos.lastPrice = r.price;
        pos.currency = r.assetCurrency;
        if (r.quantity) pos.lastEur = paid / r.quantity;
        if (r.assetName) pos.name = r.assetName;
        y.bought += paid;
        break;
      }
      case "sell": {
        if (!r.assetId) break;
        const pos = position(r);
        const qty = r.quantity ?? 0;
        // Average cost: the share of the cost that leaves with these shares.
        const part = pos.quantity > DUST ? Math.min(qty / pos.quantity, 1) : 1;
        pos.cost -= pos.cost * part;
        pos.quantity -= qty;
        if (pos.quantity < DUST) {
          pos.quantity = 0;
          pos.cost = 0;
        }
        pos.sold += amount;
        if (qty) pos.lastEur = amount / qty;
        pos.realized += r.profitLoss ?? 0;
        pos.trades += 1;
        pos.lastDate = r.time.slice(0, 10);
        pos.lastPrice = r.price;
        pos.currency = r.assetCurrency;
        p.realized += r.profitLoss ?? 0;
        y.sold += amount;
        break;
      }
      case "dividend":
        p.dividends += amount;
        y.dividends += amount;
        if (r.assetId) position(r).dividends += amount;
        break;
      case "interest":
        p.interest += amount;
        y.interest += amount;
        break;
      case "fee":
        if (r.type === "Subscription Fee") p.subscriptionFees += -amount;
        else p.tradingFees += -amount;
        y.costs += -amount;
        break;
      case "tax":
        p.tax += -amount;
        y.costs += -amount;
        if (r.assetId && positions.has(r.assetId)) position(r).tax += -amount;
        break;
      case "bonus":
        p.bonus += amount;
        break;
      default:
        p.otherIncome += amount;
    }
  }

  p.positions = [...positions.values()]
    .map((pos) => ({ ...pos, open: pos.quantity > DUST }))
    .sort((a, b) => Number(b.open) - Number(a.open) || b.cost - a.cost || b.bought - a.bought);
  p.openCost = p.positions.reduce((t, pos) => t + (pos.open ? pos.cost : 0), 0);
  p.years = [...years.values()].sort((a, b) => b.year.localeCompare(a.year));
  p.deposits = [...deposits.entries()]
    .map(([month, amount]) => ({ month, amount }))
    .sort((a, b) => a.month.localeCompare(b.month));
  return p;
}
