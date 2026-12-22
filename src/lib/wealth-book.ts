import "server-only";
import { and, eq, isNotNull, lt } from "drizzle-orm";
import { db } from "@/db";
import { expenses, settings, wealthAccounts, wealthMovements, wealthRules } from "@/db/schema";
import { todayKey } from "./month";
import { monthlyDays, needsDueDate, occurrences, replacedBy } from "./wealth-rules";

/**
 * Write down every automatic movement that has come due since the last time:
 * the transfers in `wealth_rules`, and for the account that follows the budget
 * the salary and the fixed costs.
 *
 * They're stored rather than worked out on the fly, so changing an amount only
 * affects what comes later. Like the month snapshots this happens lazily, on
 * the next visit, and before a change to income or fixed costs lands.
 * One-time entries aren't booked: they have their own date and stay editable.
 */
export async function bookMovements(userId: number): Promise<void> {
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
    const [setting] = await tx.select().from(settings).where(eq(settings.userId, userId));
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
      if (setting && Number(setting.monthlyIncome) > 0) {
        for (const day of monthlyDays(account.incomeDay ?? 1, from, today)) {
          out.push({ ...base, source: "income", name: "Inkomen", toAccountId: account.id, amount: setting.monthlyIncome, day });
        }
      }
      for (const cost of costs) {
        if (needsDueDate(cost)) continue;
        const days =
          cost.frequency === "monthly"
            ? monthlyDays(account.costsDay ?? 1, from, today)
            : occurrences(cost.nextDue ?? account.linkedFrom, cost.frequency, from, today);
        // A fixed cost with its own transfer goes off on that one's date.
        const own = allRules.find((x) => x.expenseId === cost.id);
        for (const day of days) {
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
