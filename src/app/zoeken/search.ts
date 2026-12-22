import "server-only";
import { and, count, desc, eq, gte, ilike, inArray, lte, or, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { oneTimeExpenses, oneTimeIncomes } from "@/db/schema";
import { getCategoryLinks } from "@/lib/category-links";
import { isDayKey, type DayKey } from "@/lib/month";
import { parseBalance } from "@/lib/wealth";

/** Which one-time entries to look in. */
export const ENTRY_KINDS = ["alle", "kosten", "inkomsten"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export function toEntryKind(value: unknown): EntryKind {
  return ENTRY_KINDS.find((k) => k === value) ?? "alle";
}

/** What to look for; everything but the kind can be left out. */
export interface EntryFilters {
  query: string;
  kind: EntryKind;
  /** First and last day, both included. */
  from?: DayKey;
  to?: DayKey;
  /** Smallest and largest amount, both included. */
  min?: number;
  max?: number;
}

const toDay = (v: string | null | undefined) => (isDayKey(v) ? v : undefined);
const toAmount = (v: string | null | undefined) => {
  const n = v ? parseBalance(v) : null;
  return n !== null && n >= 0 && n < 1e10 ? n : undefined;
};

/** The filters from an address; whatever makes no sense is left out. */
export function toFilters(get: (key: string) => string | null | undefined): EntryFilters {
  return {
    query: (get("q") ?? "").trim().slice(0, 120),
    kind: toEntryKind(get("soort")),
    from: toDay(get("van")),
    to: toDay(get("tot")),
    min: toAmount(get("min")),
    max: toAmount(get("max")),
  };
}

/** Entries per page: the first load, and each "Toon meer" after it. */
export const PAGE_SIZE = 100;

export interface FoundEntry {
  id: number;
  kind: "kosten" | "inkomsten";
  /** "YYYY-MM-DD" */
  date: string;
  name: string;
  amount: number;
  note: string | null;
}

type EntryTable = typeof oneTimeExpenses | typeof oneTimeIncomes;

/** Where a page of results ended: the next one starts right after this entry. */
export type EntryCursor = Pick<FoundEntry, "date" | "id" | "kind">;

/** Names that belong to a category with `query` in it: Lidl for "boodschappen". */
async function linkedNames(userId: number, query: string): Promise<string[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const links = await getCategoryLinks(userId);
  return [...links].filter(([, category]) => category.toLowerCase().includes(q)).map(([name]) => name);
}

/** This account's rows that pass the filters. */
function matching(
  table: EntryTable,
  userId: number,
  { query, from, to, min, max }: EntryFilters,
  linked: string[],
) {
  // % and _ are wildcards in LIKE; escape them so they match literally.
  const q = query.trim();
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  return and(
    eq(table.userId, userId),
    q
      ? or(
          ilike(table.name, like),
          ilike(table.note, like),
          linked.length > 0 ? inArray(sql`lower(trim(${table.name}))`, linked) : undefined,
        )
      : undefined,
    from ? gte(table.entryDate, from) : undefined,
    to ? lte(table.entryDate, to) : undefined,
    min !== undefined ? gte(table.amount, min.toFixed(2)) : undefined,
    max !== undefined ? lte(table.amount, max.toFixed(2)) : undefined,
  );
}

/**
 * This account's one-time entries across all months, newest first, optionally
 * narrowed by the filters. Shared by the search
 * page and the CSV export so both always agree. Without `page` it loads every
 * match (the export); with it, at most `limit` entries following `after`.
 */
export async function searchEntries(
  userId: number,
  filters: EntryFilters,
  page?: { limit: number; after?: EntryCursor },
): Promise<FoundEntry[]> {
  const { kind } = filters;
  const linked = await linkedNames(userId, filters.query);
  const find = async (table: EntryTable, as: FoundEntry["kind"]): Promise<FoundEntry[]> => {
    const after = page?.after;
    // The two tables number their rows separately, so a cost and an income can
    // share a date and id. Costs come first then: the income is still to come.
    const past = after
      ? as === "inkomsten" && after.kind === "kosten"
        ? sql`(${table.entryDate}, ${table.id}) <= (${after.date}::date, ${after.id}::int)`
        : sql`(${table.entryDate}, ${table.id}) < (${after.date}::date, ${after.id}::int)`
      : undefined;
    const rows = db
      .select({
        id: table.id,
        date: table.entryDate,
        name: table.name,
        amount: table.amount,
        note: table.note,
      })
      .from(table)
      .where(and(matching(table, userId, filters, linked), past))
      .orderBy(desc(table.entryDate), desc(table.id));
    return (await (page ? rows.limit(page.limit) : rows)).map((r) => ({
      ...r,
      kind: as,
      amount: Number(r.amount),
    }));
  };

  const [costs, incomes] = await Promise.all([
    kind === "inkomsten" ? [] : find(oneTimeExpenses, "kosten"),
    kind === "kosten" ? [] : find(oneTimeIncomes, "inkomsten"),
  ]);

  // The sort is stable, so on a tie the cost stays ahead of the income.
  const all = [...costs, ...incomes].sort(
    (a, b) => b.date.localeCompare(a.date) || b.id - a.id,
  );
  return page ? all.slice(0, page.limit) : all;
}

/** How many entries match and what they add up to, worked out by the database. */
export async function searchTotals(userId: number, filters: EntryFilters) {
  const { kind } = filters;
  const linked = await linkedNames(userId, filters.query);
  const total = async (table: EntryTable) => {
    const [row] = await db
      .select({ count: count(), sum: sum(table.amount) })
      .from(table)
      .where(matching(table, userId, filters, linked));
    return { count: row.count, sum: Number(row.sum ?? 0) };
  };
  const none = { count: 0, sum: 0 };
  const [costs, incomes] = await Promise.all([
    kind === "inkomsten" ? none : total(oneTimeExpenses),
    kind === "kosten" ? none : total(oneTimeIncomes),
  ]);
  return { costs, incomes, count: costs.count + incomes.count };
}
