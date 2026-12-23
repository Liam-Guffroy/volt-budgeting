import "server-only";
import { and, eq, gte, lte, sum } from "drizzle-orm";
import { db } from "@/db";
import { oneTimeExpenses } from "@/db/schema";
import type { DayKey } from "./month";
import type { DayTotals } from "./spending";

/** What was spent per day, first day first; days without costs are missing. */
export async function loadSpent(userId: number, from: DayKey, through: DayKey): Promise<DayTotals> {
  const rows = await db
    .select({ day: oneTimeExpenses.entryDate, total: sum(oneTimeExpenses.amount) })
    .from(oneTimeExpenses)
    .where(
      and(
        eq(oneTimeExpenses.userId, userId),
        gte(oneTimeExpenses.entryDate, from),
        lte(oneTimeExpenses.entryDate, through),
      ),
    )
    .groupBy(oneTimeExpenses.entryDate)
    .orderBy(oneTimeExpenses.entryDate);
  return Object.fromEntries(rows.map((r) => [r.day, Number(r.total)]));
}
