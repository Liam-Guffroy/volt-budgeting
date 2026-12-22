import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { fixedIncomes, settings, wealthAccounts, wealthMovements } from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Fixed monthly incomes: a list, each with its own amount and day. Their sum
 * is kept in `settings.monthly_income`, which is what the planner, the
 * statistics and the month snapshots calculate with.
 */
export function listIncomes(userId: number) {
  return db.select().from(fixedIncomes).where(eq(fixedIncomes.userId, userId)).orderBy(asc(fixedIncomes.id));
}

/** Set the monthly total to the sum of the list. Call after every change to it. */
export async function syncIncome(tx: Tx, userId: number): Promise<void> {
  const [{ total }] = await tx
    .select({ total: sql<string>`coalesce(sum(${fixedIncomes.amount}), 0)` })
    .from(fixedIncomes)
    .where(eq(fixedIncomes.userId, userId));
  await tx
    .insert(settings)
    .values({ userId, monthlyIncome: total })
    .onConflictDoUpdate({ target: settings.userId, set: { monthlyIncome: total } });
}

/**
 * Accounts from before the list only have the one amount: make that the first
 * income, once. The amount itself doesn't change.
 */
export async function ensureIncomes(userId: number): Promise<void> {
  const [have, [setting]] = await Promise.all([
    db.select({ id: fixedIncomes.id }).from(fixedIncomes).where(eq(fixedIncomes.userId, userId)).limit(1),
    db.select().from(settings).where(eq(settings.userId, userId)),
  ]);
  if (have.length > 0 || !setting || Number(setting.monthlyIncome) <= 0) return;

  await db.transaction(async (tx) => {
    // Locked, so two tabs loading at once don't both add it.
    const [locked] = await tx.select().from(settings).where(eq(settings.userId, userId)).for("update");
    const rows = await tx.select({ id: fixedIncomes.id }).from(fixedIncomes).where(eq(fixedIncomes.userId, userId)).limit(1);
    if (rows.length > 0 || !locked || Number(locked.monthlyIncome) <= 0) return;
    const accounts = await tx.select().from(wealthAccounts).where(eq(wealthAccounts.userId, userId));
    const [row] = await tx
      .insert(fixedIncomes)
      .values({
        userId,
        name: "Loon",
        amount: locked.monthlyIncome,
        payDay: accounts.find((a) => a.linkedFrom)?.incomeDay ?? null,
      })
      .returning({ id: fixedIncomes.id });
    // What was already booked for it belongs to this income now.
    await tx
      .update(wealthMovements)
      .set({ source: `income:${row.id}` })
      .where(sql`${wealthMovements.userId} = ${userId} and ${wealthMovements.source} = 'income'`);
  });
}
