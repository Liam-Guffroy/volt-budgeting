import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  budgets,
  categories,
  categoryLinks,
  expenses,
  fixedIncomes,
  hiddenQuickAdds,
  investmentRows,
  monthSnapshots,
  oneTimeExpenses,
  oneTimeIncomes,
  quickAdds,
  savingsGoals,
  settings,
  users,
  wealthAccounts,
  wealthBalances,
  wealthMovements,
  wealthRules,
} from "@/db/schema";
import { FREQUENCIES, monthlyEquivalent } from "@/lib/budget";
import { csvAmount, csvCell, csvDate, toCsv } from "@/lib/csv";
import { todayKey } from "@/lib/month";
import { getUserId } from "@/lib/session";
import { searchEntries, toFilters } from "../zoeken/search";

/**
 * CSV downloads of the logged-in account's own data.
 *
 *   /export?soort=eenmalig[&q=...][&type=alle|kosten|inkomsten][&van=][&tot=][&min=][&max=]   one-time entries
 *   /export?soort=vast                                             recurring costs
 *   /export?soort=alles                                            full backup (JSON)
 *
 * The one-time export takes the same filters as the search page and uses the
 * same query, so the file matches the list it was downloaded from.
 */
export async function GET(request: Request): Promise<Response> {
  const userId = await getUserId();
  if (userId === null) return new Response("Niet ingelogd.", { status: 401 });

  const params = new URL(request.url).searchParams;
  const today = todayKey();

  if (params.get("soort") === "alles") {
    return backup(userId, today);
  }

  if (params.get("soort") === "vast") {
    const rows = await db
      .select()
      .from(expenses)
      .where(eq(expenses.userId, userId))
      .orderBy(asc(expenses.position), asc(expenses.id));

    return csvResponse(
      `volt-vaste-kosten-${today}.csv`,
      toCsv(
        ["Naam", "Bedrag", "Frequentie", "Per maand"],
        rows.map((r) => [
          csvCell(r.name),
          csvAmount(Number(r.amount)),
          csvCell(FREQUENCIES[r.frequency].label),
          csvAmount(monthlyEquivalent({ amount: Number(r.amount), frequency: r.frequency })),
        ]),
      ),
    );
  }

  // Here "soort" says which file, so the kind of entry goes by "type".
  const found = await searchEntries(
    userId,
    toFilters((key) => params.get(key === "soort" ? "type" : key)),
  );

  return csvResponse(
    `volt-eenmalig-${today}.csv`,
    toCsv(
      ["Datum", "Soort", "Naam", "Bedrag", "Notitie"],
      found.map((e) => [
        csvDate(e.date),
        e.kind === "kosten" ? "Kost" : "Inkomen",
        csvCell(e.name),
        csvAmount(e.amount),
        csvCell(e.note ?? ""),
      ]),
    ),
  );
}

function csvResponse(filename: string, body: string): Response {
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      // Personal data: never let a shared cache keep it.
      "Cache-Control": "no-store",
    },
  });
}

/**
 * Everything the account owns, as one JSON file: settings, recurring costs,
 * one-time costs and income, budgets, categories, quick-adds and the frozen
 * months. Ids and user ids are left out (they only mean something inside this
 * database), and so is anything about logging in.
 */
async function backup(userId: number, today: string): Promise<Response> {
  const mine = <T extends { userId: unknown }>(table: T) => eq(table.userId as never, userId);
  const [account, setting, recurring, costs, incomes, budgetRows, links, own, quick, hidden, months, invest, wealth, wealthAuto, wealthMoved, fixed, goals] =
    await Promise.all([
      db.select({ name: users.name }).from(users).where(eq(users.id, userId)),
      db.select().from(settings).where(mine(settings)),
      db.select().from(expenses).where(mine(expenses)).orderBy(asc(expenses.position)),
      db.select().from(oneTimeExpenses).where(mine(oneTimeExpenses)).orderBy(asc(oneTimeExpenses.entryDate)),
      db.select().from(oneTimeIncomes).where(mine(oneTimeIncomes)).orderBy(asc(oneTimeIncomes.entryDate)),
      db.select().from(budgets).where(mine(budgets)),
      db.select().from(categoryLinks).where(mine(categoryLinks)),
      db.select().from(categories).where(mine(categories)),
      db.select().from(quickAdds).where(mine(quickAdds)),
      db.select().from(hiddenQuickAdds).where(mine(hiddenQuickAdds)),
      db.select().from(monthSnapshots).where(mine(monthSnapshots)).orderBy(asc(monthSnapshots.month)),
      db.select().from(investmentRows).where(mine(investmentRows)).orderBy(asc(investmentRows.occurredAt)),
      db
        .select({
          name: wealthAccounts.name,
          kind: wealthAccounts.kind,
          day: wealthBalances.day,
          amount: wealthBalances.amount,
        })
        .from(wealthBalances)
        .innerJoin(wealthAccounts, eq(wealthBalances.accountId, wealthAccounts.id))
        .where(mine(wealthAccounts))
        .orderBy(asc(wealthAccounts.id), asc(wealthBalances.day)),
      db.select().from(wealthRules).where(mine(wealthRules)).orderBy(asc(wealthRules.id)),
      db.select().from(wealthMovements).where(mine(wealthMovements)).orderBy(asc(wealthMovements.day)),
      db.select().from(fixedIncomes).where(mine(fixedIncomes)).orderBy(asc(fixedIncomes.id)),
      db.select().from(savingsGoals).where(mine(savingsGoals)).orderBy(asc(savingsGoals.id)),
    ]);

  // Drop the database's own bookkeeping from every row.
  const clean = <T extends Record<string, unknown>>(rows: T[]) =>
    rows.map(({ id: _id, userId: _user, ...rest }) => rest);

  const body = {
    app: "Volt",
    version: 1,
    exportedOn: today,
    account: account[0]?.name ?? null,
    settings: clean(setting)[0] ?? null,
    recurringCosts: clean(recurring),
    oneTimeCosts: clean(costs),
    oneTimeIncome: clean(incomes),
    budgets: clean(budgetRows),
    categories: clean(links),
    emptyCategories: clean(own),
    quickAdds: clean(quick),
    hiddenQuickAdds: clean(hidden),
    frozenMonths: clean(months),
    investmentTransactions: clean(invest),
    fixedIncomes: clean(fixed),
    savingsGoals: clean(goals),
    wealthBalances: wealth,
    wealthTransfers: clean(wealthAuto),
    wealthMovements: clean(wealthMoved),
  };

  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="volt-backup-${today}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
