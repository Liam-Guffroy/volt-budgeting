import { CircleAlert, CircleCheck, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  frequencyLabel,
  type BudgetSummary,
  type NormalizedExpense,
} from "@/lib/budget";
import { formatDay, formatEUR } from "@/lib/format";
import type { DayKey, MonthKey } from "@/lib/month";
import { reserveStatus } from "@/lib/reserve";
import { cn } from "@/lib/utils";
import { RollingAmount } from "./rolling-amount";
import { TiltCard } from "./motion/tilt-card";
import { refreezeMonth } from "./actions";
import { Collapsible } from "./collapsible";
import { ReserveBalanceForm } from "./reserve-balance-form";

/** The headline's formula line, mentioning one-offs only when there are any. */
function formula(summary: BudgetSummary): string {
  const parts = ["inkomen"];
  if (summary.oneTimeIncomeTotal > 0) parts.push("+ eenmalig inkomen");
  parts.push("− vaste kosten", "− reservering");
  if (summary.oneTimeTotal > 0) parts.push("− eenmalige kosten");
  return parts.join(" ");
}

/** "deze maand" / "volgende maand" / "over 4 maanden" */
function dueIn(monthsLeft: number): string {
  if (monthsLeft <= 0) return "deze maand";
  if (monthsLeft === 1) return "volgende maand";
  return `over ${monthsLeft} maanden`;
}

export function ResultsPanel({
  summary,
  monthLabel,
  reserveOpen,
  reserveBalance,
  today,
  currentReserve,
  frozen,
  children,
}: {
  summary: BudgetSummary;
  monthLabel: string;
  reserveOpen: boolean;
  /** What the user says is set aside for non-monthly bills. */
  reserveBalance: number;
  /** Belgian today; due dates are always measured from now, not the viewed month. */
  today: DayKey;
  /** Today's non-monthly bills (the same as summary.reserve unless the month is frozen). */
  currentReserve: NormalizedExpense[];
  /** Set when the month is calculated from its frozen income and recurring costs. */
  frozen?: { month: MonthKey; income: number };
  /** Shown between the summary and the set-asides. */
  children?: React.ReactNode;
}) {
  const negative = summary.remaining < 0;

  // The month's set-aside list. In a frozen month the rows carry no due date,
  // so they show none.
  const reserve = summary.reserve.map((expense) => ({
    expense,
    status: reserveStatus(expense, today),
  }));
  // "What should be set aside by now" is about today, so it always comes from
  // today's bills, whichever month is on screen.
  const current = currentReserve.map((expense) => reserveStatus(expense, today));
  const dated = current.filter((s) => s !== null);
  const shouldHave = dated.reduce((t, s) => t + s.shouldHave, 0);
  const gap = Math.round((reserveBalance - shouldHave) * 100) / 100;
  const undated = current.length - dated.length;


  return (
    <div className="space-y-4">
      {/* The green summary card; on phones the page shows it above the lists
          instead (see page.tsx). */}
      <div className="hidden lg:block">
        <SummaryHero summary={summary} monthLabel={monthLabel} />
      </div>

      {frozen ? (
        <Card className="space-y-3 p-4">
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>
              {monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1)} is afgesloten. Dit rekent met het inkomen (
              {formatEUR(frozen.income)}) en de vaste kosten van toen, ook als je die
              later aanpaste.
            </span>
          </p>
          <form action={refreezeMonth}>
            <input type="hidden" name="month" value={frozen.month} />
            <Button type="submit" variant="outline" size="sm">
              Herbereken met de bedragen van nu
            </Button>
          </form>
        </Card>
      ) : null}


      {children ? <div className="py-4">{children}</div> : null}

      {/* Reserve breakdown — what to set aside, per irregular bill */}
      <Collapsible
        id="reservering"
        title="Reservering per post"
        description="Maandelijks opzij te zetten voor niet-maandelijkse rekeningen"
        summary={`${formatEUR(summary.reserveTotal)} / mnd`}
        defaultOpen={reserveOpen}
      >
        <Card className="overflow-hidden">
          {summary.reserve.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">
              Nog geen niet-maandelijkse kosten. Voeg bv. een jaarlijkse verzekering toe.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {reserve.map(({ expense: e, status }) => (
                <li key={e.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{e.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {formatEUR(e.amount)} {frequencyLabel(e.frequency).toLowerCase()}
                      </p>
                    </div>
                    <p className="shrink-0 tabular-nums font-medium">
                      {formatEUR(e.monthly)}
                      <span className="ml-1 text-xs font-normal text-muted-foreground">
                        /mnd
                      </span>
                    </p>
                  </div>
                  {status ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Vervalt {formatDay(status.due, today)} ({dueIn(status.monthsLeft)}), nu{" "}
                      {formatEUR(status.shouldHave)} opzij
                    </p>
                  ) : null}
                </li>
              ))}
              <li className="flex items-center justify-between bg-muted px-4 py-3">
                <p className="font-medium">Totaal reservering</p>
                <p className="tabular-nums font-semibold">
                  {formatEUR(summary.reserveTotal)}
                </p>
              </li>
            </ul>
          )}
        </Card>

        {currentReserve.length > 0 ? (
          <Card className="space-y-3 p-4">
            {dated.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Geef een post een vervaldag (het potlood bij Terugkerende kosten) om te
                zien hoeveel er nu opzij zou moeten staan.
              </p>
            ) : (
              <>
                <div>
                  <p className="text-sm text-muted-foreground">Zou nu opzij moeten staan</p>
                  <p className="mt-1 text-xl font-semibold">{formatEUR(shouldHave)}</p>
                  {undated > 0 ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {undated} {undated === 1 ? "post" : "posten"} zonder vervaldag{" "}
                      {undated === 1 ? "telt" : "tellen"} niet mee.
                    </p>
                  ) : null}
                </div>
                <ReserveBalanceForm
                  defaultValue={reserveBalance ? String(reserveBalance).replace(".", ",") : ""}
                />
                <p
                  className={cn(
                    "flex items-center gap-1.5 text-sm font-medium",
                    gap >= 0 ? "text-[var(--color-positive)]" : "text-[var(--color-negative)]",
                  )}
                >
                  {gap >= 0 ? (
                    <CircleCheck aria-hidden className="size-4 shrink-0" />
                  ) : (
                    <CircleAlert aria-hidden className="size-4 shrink-0" />
                  )}
                  {gap >= 0
                    ? gap < 0.005
                      ? "Precies op schema."
                      : `Op schema: ${formatEUR(gap)} meer dan nodig.`
                    : `${formatEUR(-gap)} te weinig opzij.`}
                </p>
              </>
            )}
          </Card>
        ) : null}
      </Collapsible>
    </div>
  );
}


/**
 * What's left in the month, on the green card (warm red-brown when the month
 * comes up short), with small tiles for where the money comes from and goes.
 */
export function SummaryHero({
  summary,
  monthLabel,
}: {
  summary: BudgetSummary;
  monthLabel: string;
}) {
  const negative = summary.remaining < 0;
  // The hero card's small tiles: where the month's money comes from and goes.
  // One-offs only appear when the month has any.
  const tiles = [
    { label: "Inkomen", value: summary.income },
    summary.oneTimeIncomeTotal > 0 && {
      label: "Extra inkomen",
      value: summary.oneTimeIncomeTotal,
    },
    { label: "Vaste kosten", value: summary.regularTotal },
    { label: "Reserveren", value: summary.reserveTotal },
    summary.oneTimeTotal > 0 && { label: "Eenmalig", value: summary.oneTimeTotal },
  ].filter((t) => t !== false);

  return (
    <TiltCard
      aria-label={`Over in ${monthLabel}`}
      className={cn(
        "rounded-[1.75rem] p-6 text-hero-foreground",
        negative ? "bg-hero-negative" : "bg-hero",
      )}
    >
      <p className="text-sm text-hero-muted">
        {negative ? `Je komt tekort in ${monthLabel}` : `Je houdt over in ${monthLabel}`}
      </p>
      <p className="mt-1 font-display text-5xl font-bold tracking-tight tabular-nums sm:text-6xl lg:text-5xl">
        <RollingAmount value={summary.remaining} />
      </p>
      <p className="mt-2 text-xs text-hero-muted">{formula(summary)}</p>
      <dl className="mt-5 grid grid-cols-2 gap-2">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl bg-white/12 px-3 py-2.5 last:odd:col-span-2">
            <dt className="text-xs">{t.label}</dt>
            <dd className="mt-0.5 font-semibold tabular-nums">{formatEUR(t.value)}</dd>
          </div>
        ))}
      </dl>
    </TiltCard>
  );
}
