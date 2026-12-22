import "server-only";
import { and, desc, eq, gt, isNotNull, lt } from "drizzle-orm";
import { db } from "@/db";
import {
  expenses,
  fixedIncomes,
  wealthAccounts,
  wealthBalances,
  wealthMovements,
  wealthRules,
} from "@/db/schema";
import { ensureIncomes } from "./incomes";
import { monthBounds, todayKey, type DayKey } from "./month";
import { addDays, monthlyDays, needsDueDate, occurrences, replacedBy } from "./wealth-rules";

type Cost = typeof expenses.$inferSelect;
type Account = typeof wealthAccounts.$inferSelect;

/** The days a fixed cost goes off the account that follows the budget. */
function costDays(cost: Cost, account: Account, after: DayKey, through: DayKey): DayKey[] {
  if (needsDueDate(cost)) return [];
  return cost.frequency === "monthly"
    ? monthlyDays(cost.payDay ?? account.costsDay ?? 1, after, through)
    : occurrences(cost.nextDue ?? account.linkedFrom ?? after, cost.frequency, after, through);
}

/**
 * Write down every automatic movement that has come due since the last time:
 * the transfers in `wealth_rules`, and for the account that follows the budget
 * the fixed incomes and costs.
 *
 * They're stored rather than worked out on the fly, so changing an amount only
 * affects what comes later. Like the month snapshots this happens lazily, on
 * the next visit, and before a change to income or fixed costs lands.
 * One-time entries aren't booked: they have their own date and stay editable.
 */
export async function bookMovements(userId: number): Promise<void> {
  await ensureIncomes(userId);
  const today = todayKey();
  const dueRules = and(eq(wealthRules.userId, userId), lt(wealthRules.bookedThrough, today));
  const dueAccounts = and(
    eq(wealthAccounts.userId, userId),
    isNotNull(wealthAccounts.linkedFrom),
    lt(wealthAccounts.bookedThrough, today),
  );
  const [r, a] = await Promise.all([
    db.select({ id: wealthRules.id }).from(wealthRules).where(dueRules).limit(1),
    db.select({ id: wealthAccounts.id }).from(wealthAccounts).where(dueAccounts).limit(1),
  ]);
  if (r.length === 0 && a.length === 0) return;

  await db.transaction(async (tx) => {
    // Locked, so two tabs loading at once don't both book the same days.
    const accounts = await tx.select().from(wealthAccounts).where(dueAccounts).for("update");
    const rules = await tx.select().from(wealthRules).where(dueRules).for("update");
    const costs = await tx.select().from(expenses).where(eq(expenses.userId, userId));
    const allRules = await tx.select().from(wealthRules).where(eq(wealthRules.userId, userId));
    const incomes = await tx.select().from(fixedIncomes).where(eq(fixedIncomes.userId, userId));
    const out: (typeof wealthMovements.$inferInsert)[] = [];

    for (const rule of rules) {
      const cost = costs.find((c) => c.id === rule.expenseId);
      for (const day of occurrences(
        rule.startDay,
        cost?.frequency ?? rule.frequency,
        rule.bookedThrough,
        today,
      )) {
        out.push({
          userId,
          ruleId: rule.id,
          source: `rule:${rule.id}`,
          name: cost?.name ?? rule.name,
          fromAccountId: rule.fromAccountId,
          toAccountId: rule.toAccountId,
          toBux: rule.toBux,
          split: rule.split,
          amount: cost?.amount ?? rule.amount,
          day,
        });
      }
    }

    for (const account of accounts) {
      const from = account.bookedThrough;
      if (!from || !account.linkedFrom) continue;
      const base = { userId, toBux: false, split: null };
      for (const income of incomes) {
        for (const day of monthlyDays(income.payDay ?? account.incomeDay ?? 1, from, today)) {
          out.push({ ...base, source: `income:${income.id}`, name: income.name, toAccountId: account.id, amount: income.amount, day });
        }
      }
      for (const cost of costs) {
        // A fixed cost with its own transfer goes off on that one's date.
        const own = allRules.find((x) => x.expenseId === cost.id);
        for (const day of costDays(cost, account, from, today)) {
          if (own && replacedBy(day, cost.frequency, own.startDay)) continue;
          out.push({ ...base, source: `expense:${cost.id}`, name: cost.name, fromAccountId: account.id, amount: cost.amount, day });
        }
      }
    }

    if (out.length > 0) await tx.insert(wealthMovements).values(out).onConflictDoNothing();
    await tx.update(wealthRules).set({ bookedThrough: today }).where(dueRules);
    await tx.update(wealthAccounts).set({ bookedThrough: today }).where(dueAccounts);
  });
}

/** The account that follows the budget, and since when its movements count. */
async function linkedAccount(userId: number): Promise<{ account: Account; since: DayKey } | null> {
  const [account] = await db
    .select()
    .from(wealthAccounts)
    .where(and(eq(wealthAccounts.userId, userId), isNotNull(wealthAccounts.linkedFrom)));
  if (!account?.linkedFrom) return null;
  const [balance] = await db
    .select({ day: wealthBalances.day })
    .from(wealthBalances)
    .where(eq(wealthBalances.accountId, account.id))
    .orderBy(desc(wealthBalances.day))
    .limit(1);
  const since = balance && balance.day > account.linkedFrom ? balance.day : account.linkedFrom;
  return { account, since };
}

/** Replace what one source booked since the last balance. */
async function replaceBooked(
  userId: number,
  source: string,
  since: DayKey,
  rows: (typeof wealthMovements.$inferInsert)[],
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .delete(wealthMovements)
      .where(
        and(eq(wealthMovements.userId, userId), eq(wealthMovements.source, source), gt(wealthMovements.day, since)),
      );
    if (rows.length > 0) await tx.insert(wealthMovements).values(rows).onConflictDoNothing();
  });
}

/**
 * An income moved to another day: what was booked since the last balance moves
 * along, so it neither counts twice this month nor gets skipped. `income` is
 * the changed row, `amount` what it was until now.
 */
export async function moveIncome(
  userId: number,
  income: typeof fixedIncomes.$inferSelect,
  amount: string,
): Promise<void> {
  const linked = await linkedAccount(userId);
  if (!linked) return;
  const { account, since } = linked;
  const source = `income:${income.id}`;
  await replaceBooked(
    userId,
    source,
    since,
    monthlyDays(income.payDay ?? account.incomeDay ?? 1, since, todayKey()).map((day) => ({
      userId, source, name: income.name, toAccountId: account.id, amount, day,
    })),
  );
}

/** The same for a fixed cost, or for its own transfer when it has one. */
export async function moveCost(userId: number, cost: Cost, amount: string): Promise<void> {
  const today = todayKey();
  const [rule] = await db
    .select()
    .from(wealthRules)
    .where(and(eq(wealthRules.userId, userId), eq(wealthRules.expenseId, cost.id)));
  if (rule) {
    if (cost.frequency !== "monthly" || !cost.payDay) return;
    // From the month after its last one, or else the first time still to come.
    const [last] = await db
      .select({ day: wealthMovements.day })
      .from(wealthMovements)
      .where(and(eq(wealthMovements.userId, userId), eq(wealthMovements.source, `rule:${rule.id}`)))
      .orderBy(desc(wealthMovements.day))
      .limit(1);
    const after = last ? monthBounds(last.day.slice(0, 7)).last : today;
    const startDay = monthlyDays(cost.payDay, after, addDays(after, 62))[0];
    const before = addDays(startDay, -1);
    await db
      .update(wealthRules)
      .set({ startDay, bookedThrough: before < today ? before : today })
      .where(eq(wealthRules.id, rule.id));
    await bookMovements(userId);
    return;
  }

  const linked = await linkedAccount(userId);
  if (!linked) return;
  const { account, since } = linked;
  const days = costDays(cost, account, since, today);
  // A yearly bill's date moved on to next year: this year's was still paid.
  if (cost.frequency !== "monthly" && days.length === 0) return;
  const source = `expense:${cost.id}`;
  await replaceBooked(
    userId,
    source,
    since,
    days.map((day) => ({ userId, source, name: cost.name, fromAccountId: account.id, amount, day })),
  );
}
