import "server-only";
import { and, asc, eq, gt, lte, sql } from "drizzle-orm";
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
    const perDay = (t: typeof oneTimeExpenses | typeof oneTimeIncomes) =>
      db
        .select({ day: t.entryDate, total: sql<string>`sum(${t.amount})` })
        .from(t)
        .where(and(eq(t.userId, userId), gt(t.entryDate, since), lte(t.entryDate, today)))
        .groupBy(t.entryDate);
    const [out, inn] = await Promise.all([perDay(oneTimeExpenses), perDay(oneTimeIncomes)]);
    for (const r of out) linked.flows.push({ day: r.day, amount: -Number(r.total) });
    for (const r of inn) linked.flows.push({ day: r.day, amount: Number(r.total) });
  }

  return [...accounts.values()].sort(
    (a, b) => WEALTH_KIND_KEYS.indexOf(a.kind) - WEALTH_KIND_KEYS.indexOf(b.kind) || a.id - b.id,
  );
}
