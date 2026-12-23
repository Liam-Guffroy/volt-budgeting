import Link from "next/link";
import { and, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { budgets, oneTimeExpenses } from "@/db/schema";
import { budgetProgress, type BudgetProgress } from "@/lib/budgets";
import { inCategories } from "@/lib/categories";
import { getCategoryLinks } from "@/lib/category-links";
import { formatEUR } from "@/lib/format";
import { monthBounds, todayKey } from "@/lib/month";
import { cn } from "@/lib/utils";

const FILL: Record<BudgetProgress["state"], string> = {
  ok: "bg-chart-up",
  near: "bg-[var(--color-warning)]",
  over: "bg-chart-down",
};
const SHOWN = 4;

/** This month's budgets in the sidebar, the ones closest to used up first. */
export async function SideBudgets({ userId }: { userId: number }) {
  const { first, last } = monthBounds(todayKey().slice(0, 7));
  // It stands beside every page: when it can't be read, the page still works.
  const read = await Promise.all([
    db.select().from(budgets).where(eq(budgets.userId, userId)),
    db
      .select({ name: oneTimeExpenses.name, amount: oneTimeExpenses.amount })
      .from(oneTimeExpenses)
      .where(
        and(eq(oneTimeExpenses.userId, userId), gte(oneTimeExpenses.entryDate, first), lte(oneTimeExpenses.entryDate, last)),
      ),
    getCategoryLinks(userId),
  ]).catch(() => null);
  if (!read) return null;
  const [rows, costs, links] = read;
  const all = budgetProgress(
    rows.map((b) => ({ ...b, amount: Number(b.amount) })),
    inCategories(costs.map((c) => ({ ...c, amount: Number(c.amount) })), links),
  ).sort((a, b) => b.ratio - a.ratio);

  return (
    <>
      <p className="mb-2 flex items-baseline justify-between gap-2 text-[13px]">
        <span className="font-semibold">Budgetten</span>
        <Link href="/#budgetten" className="rounded text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
          {all.length === 0 ? "Eerste maken" : all.length > SHOWN ? `Alle ${all.length}` : "Bekijken"}
        </Link>
      </p>
      {all.length === 0 ? (
        <p className="text-[13px] whitespace-normal text-muted-foreground">Je hebt er nog geen.</p>
      ) : (
        <ul className="space-y-2.5">
          {all.slice(0, SHOWN).map((b) => (
            <li key={b.id} className="text-[13px]">
              <p className="flex justify-between gap-2">
                <span className="truncate">{b.name}</span>
                <span className={cn("shrink-0 tabular-nums", b.state === "over" ? "font-medium text-[var(--color-negative)]" : "text-muted-foreground")}>
                  {b.state === "over" ? `${formatEUR(-b.remaining)} over` : `nog ${formatEUR(b.remaining)}`}
                </span>
              </p>
              <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className={cn("h-full rounded-full", FILL[b.state])} style={{ width: `${Math.min(b.ratio, 1) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
