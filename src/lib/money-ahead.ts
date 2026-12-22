import "server-only";
import { and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { expenses, oneTimeExpenses, oneTimeIncomes, wealthRules } from "@/db/schema";
import { loadAccounts } from "@/app/vermogen/accounts";
import { listIncomes } from "./incomes";
import type { DayKey } from "./month";
import type { UpcomingInput } from "./upcoming";
import { firstBalanceDay, worthOn } from "./wealth";

/**
 * Everything `upcoming` needs for the days `from`..`through`, and the account
 * that follows the budget with its balance per day (null when not known).
 */
export async function loadMoneyAhead(userId: number, from: DayKey, through: DayKey) {
  const entries = (t: typeof oneTimeExpenses | typeof oneTimeIncomes) =>
    db
      .select({ id: t.id, day: t.entryDate, name: t.name, amount: t.amount })
      .from(t)
      .where(and(eq(t.userId, userId), gte(t.entryDate, from), lte(t.entryDate, through)));

  const [costs, incomes, rules, accounts, out, inn] = await Promise.all([
    db.select().from(expenses).where(eq(expenses.userId, userId)),
    listIncomes(userId),
    db.select().from(wealthRules).where(eq(wealthRules.userId, userId)),
    loadAccounts(userId),
    entries(oneTimeExpenses),
    entries(oneTimeIncomes),
  ]);
  const account = accounts.find((a) => a.linkedFrom) ?? null;
  const known = account ? firstBalanceDay([account]) : null;

  const input: UpcomingInput = {
    costs: costs.map((c) => ({ ...c, amount: Number(c.amount) })),
    incomes: incomes.map((i) => ({ ...i, amount: Number(i.amount) })),
    dated: [
      ...out.map((e) => ({ ...e, amount: -Number(e.amount), once: { type: "expense" as const, id: e.id } })),
      ...inn.map((e) => ({ ...e, amount: Number(e.amount), once: { type: "income" as const, id: e.id } })),
    ],
    rules: rules.map((r) => ({ ...r, amount: Number(r.amount) })),
    linked: account?.linkedFrom ? { ...account, linkedFrom: account.linkedFrom } : null,
  };
  return {
    input,
    account,
    balanceOn: account ? (day: DayKey) => (known && day >= known ? worthOn(account, day) : null) : null,
  };
}
