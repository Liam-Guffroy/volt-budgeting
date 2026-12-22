import { asc, eq } from "drizzle-orm";
import { ChevronDown } from "lucide-react";
import { db } from "@/db";
import { savingsGoals } from "@/db/schema";
import { formatDay, formatEUR } from "@/lib/format";
import { goalProgress, type GoalProgress } from "@/lib/goals";
import { monthText, type DayKey } from "@/lib/month";
import { addMonths } from "@/lib/reserve";
import { cn } from "@/lib/utils";
import { firstBalanceDay, worthOn, type WealthAccount } from "@/lib/wealth";
import { ConfirmForm } from "../confirm-form";
import { FoldCard } from "../fold-card";
import { deleteGoal } from "./goal-actions";
import { GoalForm } from "./goal-form";
import { GoalParty } from "./goal-party";

/** How far back "lately" goes when working out how fast an account grows. */
const PACE_MONTHS = 6;

/** What is being saved for, how far along it is and what it takes to get there. */
export async function GoalsCard({
  userId,
  accounts,
  today,
}: {
  userId: number;
  accounts: WealthAccount[];
  today: DayKey;
}) {
  const rows = await db
    .select()
    .from(savingsGoals)
    .where(eq(savingsGoals.userId, userId))
    .orderBy(asc(savingsGoals.id));
  const usable = accounts.filter((a) => a.kind !== "schuld");
  const before = addMonths(today, -PACE_MONTHS);
  const goals = goalProgress(
    rows.map((r) => ({ ...r, target: Number(r.target), saved: Number(r.saved) })),
    new Map(
      usable.map((a) => {
        const balance = worthOn(a, today);
        const first = firstBalanceDay([a]);
        const known = first !== null && first <= before;
        return [a.id, { balance, growth: known ? (balance - worthOn(a, before)) / PACE_MONTHS : null }];
      }),
    ),
    today,
  );
  const total = goals.reduce((t, g) => t + g.has, 0);
  const names = usable.map(({ id, name }) => ({ id, name }));

  return (
    <FoldCard
      id="vermogen-doelen"
      title="Spaardoelen"
      description={
        goals.length > 0
          ? "Tik op een doel om het aan te passen. Doelen op dezelfde rekening delen het saldo, het vroegste eerst."
          : "Geef een bedrag en een datum, dan zie je hoeveel je er elke maand voor opzij moet zetten."
      }
      summary={goals.length > 0 ? formatEUR(total) : undefined}
    >
      {goals.length > 0 ? (
        <ul className="mb-6 divide-y divide-border border-b border-border">
          {goals.map((g) => (
            <li key={g.id}>
              <details className="group">
                <summary className="relative cursor-pointer list-none rounded-md py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                  <GoalMeter goal={g} account={names.find((a) => a.id === g.accountId)?.name} today={today} />
                </summary>
                <div className="space-y-4 pb-5 pt-2">
                  {/* Keyed: a saved change starts the form from the new values. */}
                  <GoalForm key={JSON.stringify([g.name, g.target, g.byDay, g.accountId, g.saved])} goal={g} accounts={names} today={today} />
                  <div className="flex justify-end border-t border-border pt-4">
                    <ConfirmForm
                      action={deleteGoal}
                      id={g.id}
                      label="Verwijderen"
                      question={`Het doel “${g.name}” verwijderen? Aan je geld verandert niets.`}
                      confirmLabel="Ja, verwijderen"
                    />
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
      ) : null}
      {goals.length > 0 ? <h3 className="mb-3 text-sm font-medium">Nieuw doel</h3> : null}
      <GoalForm accounts={names} today={today} />
    </FoldCard>
  );
}

function GoalMeter({ goal: g, account, today }: { goal: GoalProgress; account?: string; today: DayKey }) {
  const done = g.remaining <= 0;
  const percent = Math.floor(g.ratio * 100);
  return (
    <>
      <GoalParty id={g.id} done={done} />
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate font-medium">{g.name}</p>
        <p className="shrink-0 text-sm tabular-nums">
          <span className="font-medium">{formatEUR(g.has)}</span>
          <span className="text-muted-foreground"> van {formatEUR(g.target)}</span>
        </p>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
      </div>
      <div
        role="meter"
        aria-label={`${g.name}: ${percent}% gespaard`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted"
      >
        <div className="grow-x h-full rounded-full bg-chart-up" style={{ width: `${g.ratio * 100}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">
        {done ? (
          <span className="font-medium text-[var(--color-positive)]">Je hebt genoeg gespaard</span>
        ) : g.late ? (
          <span className="font-medium text-[var(--color-negative)]">
            Nog {formatEUR(g.remaining)} te gaan, de datum ({formatDay(g.byDay!, today)}) is voorbij
          </span>
        ) : g.perMonth !== null ? (
          <>
            Nog {formatEUR(g.remaining)}: <span className="text-foreground">{formatEUR(g.perMonth)} per maand</span>{" "}
            tot {formatDay(g.byDay!, today)}
          </>
        ) : (
          `Nog ${formatEUR(g.remaining)} te gaan`
        )}
        {account ? `, op ${account}` : ""}.
        {g.expected && !done ? (
          <span className={cn(g.byDay && g.expected > g.byDay && "text-warning-ink")}>
            {" "}
            Groeit die rekening zoals de voorbije {PACE_MONTHS} maanden, dan ben je er in{" "}
            {monthText(g.expected.slice(0, 7))}.
          </span>
        ) : null}
      </p>
    </>
  );
}
