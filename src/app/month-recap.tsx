import Link from "next/link";
import { cookies } from "next/headers";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { ArrowDownRight, ArrowUpRight, CalendarCheck, X } from "lucide-react";
import { db } from "@/db";
import { oneTimeExpenses, oneTimeIncomes, users } from "@/db/schema";
import { Card } from "@/components/ui/card";
import type { BudgetExpense } from "@/lib/budget";
import type { Budget } from "@/lib/budgets";
import { formatEUR } from "@/lib/format";
import { basesFrom, frozenRange } from "@/lib/history";
import { currentMonth, shiftMonth, todayKey, type MonthKey } from "@/lib/month";
import { RECAP_COOKIE, RECAP_DAYS, buildRecap } from "@/lib/recap";
import type { DatedEntry } from "@/lib/stats";
import { summarizeMonth } from "@/lib/year";
import { cn } from "@/lib/utils";
import { dismissRecap } from "./actions";
import { inCategories } from "@/lib/categories";
import { getCategoryLinks } from "@/lib/category-links";

const monthName = new Intl.DateTimeFormat("nl-BE", { month: "long", timeZone: "UTC" });
const nameOf = (m: MonthKey) =>
  monthName.format(new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1)));
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function toEntries(rows: { entryDate: string; name: string; amount: string }[]): DatedEntry[] {
  return rows.map((r) => ({ date: r.entryDate, name: r.name, amount: Number(r.amount) }));
}

/**
 * "How did last month go?" — on the planner during the first RECAP_DAYS days
 * of a month, until closed. Skipped when the account didn't exist yet last
 * month. Loads its own data so the planner stays as it was without it.
 */
export async function MonthRecap({
  userId,
  current,
  budgets,
}: {
  userId: number;
  /** Today's income and recurring costs, for months without a frozen copy. */
  current: { income: number; expenses: BudgetExpense[] };
  budgets: Budget[];
}) {
  const now = currentMonth();
  const day = Number(todayKey().slice(8, 10));
  const last = shiftMonth(now, -1);
  const before = shiftMonth(now, -2);
  if (day > RECAP_DAYS) return null;
  if ((await cookies()).get(RECAP_COOKIE)?.value === last) return null;

  const [account] = await db
    .select({
      createdMonth: sql<string>`to_char((${users.createdAt} at time zone current_setting('TimeZone')) at time zone 'Europe/Brussels', 'YYYY-MM')`,
    })
    .from(users)
    .where(eq(users.id, userId));
  const firstMonth = account?.createdMonth ?? now;
  if (last < firstMonth) return null;
  const hasBefore = before >= firstMonth;

  const range = <T extends typeof oneTimeExpenses | typeof oneTimeIncomes>(table: T) =>
    and(eq(table.userId, userId), gte(table.month, before), lte(table.month, last));
  const [costRows, incomeRows, frozen, links] = await Promise.all([
    db
      .select({ entryDate: oneTimeExpenses.entryDate, name: oneTimeExpenses.name, amount: oneTimeExpenses.amount })
      .from(oneTimeExpenses)
      .where(range(oneTimeExpenses)),
    db
      .select({ entryDate: oneTimeIncomes.entryDate, name: oneTimeIncomes.name, amount: oneTimeIncomes.amount })
      .from(oneTimeIncomes)
      .where(range(oneTimeIncomes)),
    frozenRange(userId, before, last),
    getCategoryLinks(userId),
  ]);
  const bases = basesFrom(frozen, [before, last], current);
  const costs = toEntries(costRows);
  const incomes = toEntries(incomeRows);

  const summary = (m: MonthKey) => summarizeMonth(m, bases.get(m) ?? current, costs, incomes, now);
  const recap = buildRecap(
    summary(last),
    hasBefore ? summary(before) : null,
    inCategories(
      costs.filter((c) => c.date.startsWith(last)),
      links,
    ),
    budgets,
  );
  // Nothing entered at all: no story to tell.
  if (recap.income === 0 && recap.remaining === 0) return null;

  const lastName = nameOf(last);
  const short = recap.remaining < 0;

  return (
    <Card className="relative mb-6 overflow-hidden p-6">
      <form action={dismissRecap} className="absolute right-2 top-2">
        <input type="hidden" name="month" value={last} />
        <button
          type="submit"
          aria-label={`Terugblik op ${lastName} sluiten`}
          className="flex hit-lg size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" />
        </button>
      </form>

      <p className="flex items-center gap-2 text-sm font-medium text-primary">
        <CalendarCheck className="size-4" aria-hidden />
        Terugblik op {lastName}
      </p>

      <p className="mt-2 pr-8 text-lg">
        {short ? "Je kwam " : "Je hield "}
        <span
          className={cn(
            "font-semibold tabular-nums",
            short ? "text-[var(--color-negative)]" : "text-[var(--color-positive)]",
          )}
        >
          {formatEUR(Math.abs(recap.remaining))}
        </span>
        {short ? " tekort" : " over"} van {formatEUR(recap.income)}.
      </p>

      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
        {recap.change !== null && recap.change !== 0 ? (
          <li className="flex items-center gap-1.5">
            {recap.change > 0 ? (
              <ArrowUpRight className="size-4 text-[var(--color-positive)]" aria-hidden />
            ) : (
              <ArrowDownRight className="size-4 text-[var(--color-negative)]" aria-hidden />
            )}
            {formatEUR(Math.abs(recap.change))} {recap.change > 0 ? "meer" : "minder"} dan{" "}
            {nameOf(before)}
          </li>
        ) : null}
        {recap.biggest ? (
          <li>
            Meeste uitgaven: <span className="font-medium text-foreground">{recap.biggest.label}</span>{" "}
            ({formatEUR(recap.biggest.total)})
          </li>
        ) : null}
        {recap.budgets ? (
          <li>
            <span className="font-medium text-foreground">
              {recap.budgets.kept} van {recap.budgets.total}
            </span>{" "}
            {recap.budgets.total === 1 ? "budget" : "budgetten"} gehaald
          </li>
        ) : null}
      </ul>

      <Link
        href={`/statistieken?month=${last}`}
        className="mt-3 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        {capital(lastName)} bekijken
      </Link>
    </Card>
  );
}
