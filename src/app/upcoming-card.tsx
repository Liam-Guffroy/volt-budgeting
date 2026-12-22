import { and, eq, gt, lte } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { db } from "@/db";
import { expenses, oneTimeExpenses, oneTimeIncomes, wealthRules } from "@/db/schema";
import { formatDay, formatEUR } from "@/lib/format";
import { listIncomes } from "@/lib/incomes";
import { todayKey } from "@/lib/month";
import { runBalance, upcoming, type UpcomingItem } from "@/lib/upcoming";
import { cn } from "@/lib/utils";
import { worthOn } from "@/lib/wealth";
import { addDays } from "@/lib/wealth-rules";
import { Collapsible } from "./collapsible";
import { ShowMore } from "./show-more";
import { Bone } from "./skeletons";
import { loadAccounts } from "./vermogen/accounts";

const DAYS = 30;
const SHOWN = 6;

const signedEUR = (v: number) => (v > 0 ? "+" : "") + formatEUR(v);

/**
 * The next 30 days: which fixed costs and incomes are still to come, and what
 * that leaves on the account that follows the budget, if there is one. About
 * today, whichever month is on screen.
 */
export async function UpcomingCard({ userId, defaultOpen }: { userId: number; defaultOpen: boolean }) {
  const today = todayKey();
  const through = addDays(today, DAYS);
  const later = (t: typeof oneTimeExpenses | typeof oneTimeIncomes) =>
    db
      .select({ day: t.entryDate, name: t.name, amount: t.amount })
      .from(t)
      .where(and(eq(t.userId, userId), gt(t.entryDate, today), lte(t.entryDate, through)));

  const [costs, incomes, rules, accounts, out, inn] = await Promise.all([
    db.select().from(expenses).where(eq(expenses.userId, userId)),
    listIncomes(userId),
    db.select().from(wealthRules).where(eq(wealthRules.userId, userId)),
    loadAccounts(userId),
    later(oneTimeExpenses),
    later(oneTimeIncomes),
  ]);
  const account = accounts.find((a) => a.linkedFrom);

  const { items, undated } = upcoming(
    {
      costs: costs.map((c) => ({ ...c, amount: Number(c.amount) })),
      incomes: incomes.map((i) => ({ ...i, amount: Number(i.amount) })),
      dated: [
        ...out.map((e) => ({ ...e, amount: -Number(e.amount) })),
        ...inn.map((e) => ({ ...e, amount: Number(e.amount) })),
      ],
      rules: rules.map((r) => ({ ...r, amount: Number(r.amount) })),
      linked: account?.linkedFrom ? { ...account, linkedFrom: account.linkedFrom } : null,
    },
    today,
    through,
  );
  const now = account ? worthOn(account, today) : 0;
  const run = runBalance(items, now);
  const toPay = items.reduce((t, i) => t + Math.min(i.amount, 0), 0);

  const row = (item: UpcomingItem, i: number) => (
    <li key={`${item.day}-${i}`} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{item.name}</p>
        <p className="text-xs text-muted-foreground">{formatDay(item.day, today)}</p>
      </div>
      <div className="shrink-0 text-right tabular-nums">
        <p className={cn("text-sm font-medium", item.amount > 0 && "text-[var(--color-positive)]")}>
          {signedEUR(item.amount)}
        </p>
        {account ? (
          <p
            className={cn(
              "text-xs",
              run.after[i] < 0 ? "text-[var(--color-negative)]" : "text-muted-foreground",
            )}
          >
            <span className="sr-only">daarna </span>
            {formatEUR(run.after[i])}
          </p>
        ) : null}
      </div>
    </li>
  );

  return (
    <Collapsible
      id="komende"
      title="Komt eraan"
      description={`De komende ${DAYS} dagen, vanaf vandaag`}
      summary={toPay < 0 ? formatEUR(toPay) : undefined}
      defaultOpen={defaultOpen}
    >
      <Card className="overflow-hidden">
        {account && items.length > 0 ? (
          <div className="border-b border-border px-4 py-4">
            <p className="text-sm text-muted-foreground">
              {account.name} op {formatDay(through, today)}
            </p>
            <p
              className={cn(
                "mt-0.5 font-display text-2xl font-bold tabular-nums",
                run.end < 0 && "text-[var(--color-negative)]",
              )}
            >
              {formatEUR(run.end)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Nu {formatEUR(now)}, zonder nieuwe eenmalige kosten.
              {run.lowest ? (
                <span className={cn(run.lowest.balance < 0 && "font-medium text-[var(--color-negative)]")}>
                  {" "}
                  Laagste stand {formatEUR(run.lowest.balance)} op {formatDay(run.lowest.day, today)}.
                </span>
              ) : null}
            </p>
          </div>
        ) : null}

        {items.length === 0 ? (
          <p className="px-4 py-5 text-sm text-muted-foreground">
            Niets gepland. Geef je vaste kosten en inkomens een dag (het potlood naast een kost) om ze hier te
            zien aankomen.
          </p>
        ) : (
          <ul className="divide-y divide-border">{items.slice(0, SHOWN).map(row)}</ul>
        )}
        <div className={cn(items.length > SHOWN && "border-t border-border")}>
          <ShowMore count={items.length - SHOWN} className="px-4">
            <ul className="divide-y divide-border border-t border-border">
              {items.slice(SHOWN).map((item, i) => row(item, i + SHOWN))}
            </ul>
          </ShowMore>
        </div>
        <Link
          href="/agenda"
          className="block border-t border-border px-4 py-3 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          Bekijk en plan in de agenda
        </Link>
        {undated > 0 && items.length > 0 ? (
          <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
            {undated} {undated === 1 ? "post heeft" : "posten hebben"} nog geen dag en{" "}
            {undated === 1 ? "staat" : "staan"} hier niet bij.
          </p>
        ) : null}
      </Card>
    </Collapsible>
  );
}

/** Holds the card's place while it loads; the rest of the planner doesn't wait. */
export function UpcomingBone() {
  return (
    <div>
      <Bone className="h-6 w-36" />
      <Card className="mt-4 space-y-3 p-4">
        <Bone className="h-7 w-32" />
        <Bone className="h-4 w-full" />
        <Bone className="h-4 w-full" />
        <Bone className="h-4 w-2/3" />
      </Card>
    </div>
  );
}
