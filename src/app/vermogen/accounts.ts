import "server-only";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  oneTimeExpenses,
  oneTimeIncomes,
  wealthAccounts,
  wealthBalances,
  wealthMovements,
} from "@/db/schema";
import { todayKey } from "@/lib/month";
import { toWealthKind, WEALTH_KIND_KEYS, type WealthAccount } from "@/lib/wealth";

/** This user's accounts with their balances and everything that moved on them. */
export async function loadAccounts(userId: number): Promise<WealthAccount[]> {
  const today = todayKey();
  const [rows, moves] = await Promise.all([
    db
      .select({
        account: wealthAccounts,
        balanceId: wealthBalances.id,
        day: wealthBalances.day,
        amount: wealthBalances.amount,
      })
      .from(wealthAccounts)
      .leftJoin(wealthBalances, eq(wealthBalances.accountId, wealthAccounts.id))
      .where(eq(wealthAccounts.userId, userId))
      .orderBy(asc(wealthAccounts.id), asc(wealthBalances.day)),
    db.select().from(wealthMovements).where(eq(wealthMovements.userId, userId)),
  ]);

  const accounts = new Map<number, WealthAccount>();
  for (const r of rows) {
    const a: WealthAccount = accounts.get(r.account.id) ?? {
      id: r.account.id,
      name: r.account.name,
      kind: toWealthKind(r.account.kind),
      linkedFrom: r.account.linkedFrom,
      incomeDay: r.account.incomeDay,
      costsDay: r.account.costsDay,
      yearlyChange: r.account.yearlyChange === null ? null : Number(r.account.yearlyChange),
      balances: [],
      flows: [],
    };
    accounts.set(a.id, a);
    if (r.balanceId !== null && r.day !== null) {
      a.balances.push({ id: r.balanceId, day: r.day, amount: Number(r.amount) });
    }
  }

  for (const m of moves) {
    if (m.fromAccountId) accounts.get(m.fromAccountId)?.flows.push({ day: m.day, amount: -Number(m.amount) });
    if (m.toAccountId) accounts.get(m.toAccountId)?.flows.push({ day: m.day, amount: Number(m.amount) });
  }

  // The account that follows the budget also gets the one-time entries.
  const linked = [...accounts.values()].find((a) => a.linkedFrom);
  if (linked?.linkedFrom) {
    const since = linked.linkedFrom;
    // Later the same day as a balance filled in that day: comes on top of it.
    const late = (t: typeof oneTimeExpenses | typeof oneTimeIncomes) =>
      sql<boolean>`coalesce(${t.createdAt} > ${wealthBalances.savedAt} and ((${wealthBalances.savedAt} at time zone current_setting('TimeZone')) at time zone 'Europe/Brussels')::date = ${wealthBalances.day}, false)`;
    const perDay = (t: typeof oneTimeExpenses | typeof oneTimeIncomes) =>
      db
        .select({ day: t.entryDate, late: late(t), total: sql<string>`sum(${t.amount})` })
        .from(t)
        .leftJoin(wealthBalances, and(eq(wealthBalances.accountId, linked.id), eq(wealthBalances.day, t.entryDate)))
        .where(and(eq(t.userId, userId), gte(t.entryDate, since), lte(t.entryDate, today)))
        // By position: the second column is the expression above.
        .groupBy(t.entryDate, sql`2`);
    const [out, inn] = await Promise.all([perDay(oneTimeExpenses), perDay(oneTimeIncomes)]);
    for (const r of out) linked.flows.push({ day: r.day, late: r.late, amount: -Number(r.total) });
    for (const r of inn) linked.flows.push({ day: r.day, late: r.late, amount: Number(r.total) });
  }

  return [...accounts.values()].sort(
    (a, b) => WEALTH_KIND_KEYS.indexOf(a.kind) - WEALTH_KIND_KEYS.indexOf(b.kind) || a.id - b.id,
  );
}
