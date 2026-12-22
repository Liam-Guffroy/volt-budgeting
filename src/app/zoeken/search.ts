import "server-only";
import { and, count, desc, eq, ilike, or, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { oneTimeExpenses, oneTimeIncomes } from "@/db/schema";

/** Which one-time entries to look in. */
export const ENTRY_KINDS = ["alle", "kosten", "inkomsten"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export function toEntryKind(value: unknown): EntryKind {
  return ENTRY_KINDS.find((k) => k === value) ?? "alle";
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

/** This account's rows, optionally only names or notes containing `query`. */
function matching(table: EntryTable, userId: number, query: string) {
  // % and _ are wildcards in LIKE; escape them so they match literally.
  const q = query.trim();
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  return and(
    eq(table.userId, userId),
    q ? or(ilike(table.name, like), ilike(table.note, like)) : undefined,
  );
}

/**
 * This account's one-time entries across all months, newest first, optionally
 * narrowed to names or notes containing `query` (case-insensitive). Shared by the search
 * page and the CSV export so both always agree. Without `page` it loads every
 * match (the export); with it, at most `limit` entries following `after`.
 */
export async function searchEntries(
  userId: number,
  query: string,
  kind: EntryKind,
  page?: { limit: number; after?: EntryCursor },
): Promise<FoundEntry[]> {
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
      .where(and(matching(table, userId, query), past))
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
export async function searchTotals(userId: number, query: string, kind: EntryKind) {
  const total = async (table: EntryTable) => {
    const [row] = await db
      .select({ count: count(), sum: sum(table.amount) })
      .from(table)
      .where(matching(table, userId, query));
    return { count: row.count, sum: Number(row.sum ?? 0) };
  };
  const none = { count: 0, sum: 0 };
  const [costs, incomes] = await Promise.all([
    kind === "inkomsten" ? none : total(oneTimeExpenses),
    kind === "kosten" ? none : total(oneTimeIncomes),
  ]);
  return { costs, incomes, count: costs.count + incomes.count };
}
