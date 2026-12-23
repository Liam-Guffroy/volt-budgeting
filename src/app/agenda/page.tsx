import type { Metadata } from "next";
import Link from "next/link";
import { and, eq, gte, lte, sum } from "drizzle-orm";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { oneTimeExpenses, savingsGoals } from "@/db/schema";
import { buildAgenda, weekNumber, weekStart } from "@/lib/agenda";
import { formatDay, formatEUR } from "@/lib/format";
import { loadMoneyAhead } from "@/lib/money-ahead";
import { isDayKey, monthBounds, monthText, todayKey, toMonth, type DayKey } from "@/lib/month";
import { requireUser } from "@/lib/session";
import { spendingLevels, weekdayAverages } from "@/lib/spending";
import { addDays } from "@/lib/wealth-rules";
import { monthWhere, type Where } from "@/lib/where";
import { AppHeader } from "../app-header";
import { FoldCard } from "../fold-card";
import { MonthNav } from "../month-nav";
import { Tile } from "../statistieken/parts";
import { AgendaView } from "./agenda-view";
import { StepNav, ViewSwitch, type AgendaMode } from "./view-nav";
import { WeekdayCard } from "./weekday-card";
import { YearView } from "./year-view";

export const metadata: Metadata = { title: "Agenda — Volt" };

/**
 * A week, a month or a year on a calendar: fixed costs, incomes, automatic transfers, goals and
 * everything entered or planned by hand, with the balance each day leaves.
 * Something planned is an ordinary one-time entry on a later day, so it counts
 * in its month on every other page too.
 */
export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; dag?: string; week?: string; jaar?: string }>;
}) {
  const userId = await requireUser();
  const params = await searchParams;
  const today = todayKey();
  const month = isDayKey(params.dag) ? params.dag.slice(0, 7) : toMonth(params.month);
  const mode: AgendaMode = isDayKey(params.week) ? "week" : /^20\d\d$/.test(params.jaar ?? "") ? "jaar" : "maand";
  const { first, last } =
    mode === "week"
      ? { first: weekStart(params.week!), last: addDays(weekStart(params.week!), 6) }
      : mode === "jaar"
        ? { first: `${params.jaar}-01-01`, last: `${params.jaar}-12-31` }
        : monthBounds(month);
  // Entries between now and these days too, for the balance they start with.
  const from = first < today ? first : today;
  // Colours compare a day with the rest of its year, whichever view it's in.
  const yearStart = `${first.slice(0, 4)}-01-01`;
  const yearEnd = `${last.slice(0, 4)}-12-31`;
  const spentThrough = yearEnd < today ? yearEnd : today;
  const [{ input, account, balanceOn }, goals, spent] = await Promise.all([
    loadMoneyAhead(userId, from, addDays(last, 35)),
    db.select().from(savingsGoals).where(eq(savingsGoals.userId, userId)),
    first > today
      ? []
      : db
          .select({ day: oneTimeExpenses.entryDate, total: sum(oneTimeExpenses.amount) })
          .from(oneTimeExpenses)
          .where(
            and(
              eq(oneTimeExpenses.userId, userId),
              gte(oneTimeExpenses.entryDate, yearStart),
              lte(oneTimeExpenses.entryDate, spentThrough),
            ),
          )
          .groupBy(oneTimeExpenses.entryDate)
          .orderBy(oneTimeExpenses.entryDate),
  ]);
  const totals = Object.fromEntries(spent.map((s) => [s.day, Number(s.total)]));
  const levels = spendingLevels(totals);

  const { events, balances, toPay, toGet, lowest, undated } = buildAgenda(
    input,
    goals.map((g) => ({ ...g, target: Number(g.target) })),
    { first, last },
    today,
    balanceOn,
  );

  const finished = last < today;
  const isCurrent = first <= today && today <= last;
  // Where another view opens: today when it's on screen.
  const anchor = isCurrent ? today : first;
  const days: DayKey[] = [];
  if (mode !== "jaar") for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);
  const planned = events.filter((e) => e.once && e.day > today);
  const end = balances[last];
  const year = Number(first.slice(0, 4));
  const week = `Week ${weekNumber(first)}`;
  const label = mode === "week" ? "deze week" : mode === "jaar" ? String(year) : monthText(month);
  const where: Where =
    mode === "maand"
      ? monthWhere(month, "/agenda")
      : mode === "week"
        ? { label: week, ...(isCurrent ? {} : { resetHref: `/agenda?week=${today}`, resetLabel: "Naar deze week" }) }
        : { label, ...(isCurrent ? {} : { resetHref: `/agenda?jaar=${today.slice(0, 4)}`, resetLabel: "Naar dit jaar" }) };
  // Of months gone by only what was entered is known.
  const entriesOnly = last.slice(0, 7) < today.slice(0, 7);
  const picked = isDayKey(params.dag)
    ? params.dag
    : isCurrent
      ? today
      : (events.map((e) => e.day).sort()[0] ?? first);

  return (
    <div className="page mx-auto max-w-5xl px-4 py-8">
      <AppHeader active="agenda" where={where} />
      <div className="mb-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
        {mode === "maand" ? (
          <MonthNav month={month} basePath="/agenda" />
        ) : mode === "week" ? (
          <StepNav
            unit="week"
            label={week}
            detail={`${formatDay(first, first)} tot ${formatDay(last, today)}`}
            previous={`/agenda?week=${addDays(first, -7)}`}
            next={`/agenda?week=${addDays(first, 7)}`}
          />
        ) : (
          <StepNav unit="jaar" label={label} previous={`/agenda?jaar=${year - 1}`} next={`/agenda?jaar=${year + 1}`} />
        )}
        <ViewSwitch mode={mode} day={anchor} />
      </div>

      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Tile label={finished ? "Uitgegeven" : "Nog te betalen"} value={formatEUR(-toPay || 0)}>
            {entriesOnly ? "aan eenmalige kosten" : finished ? `in ${label}` : isCurrent ? `van morgen tot ${formatDay(last, today)}` : `in ${label}`}
          </Tile>
          <Tile label={finished ? "Ontvangen" : "Nog te ontvangen"} value={formatEUR(toGet)}>
            {entriesOnly ? "aan eenmalig inkomen" : finished ? `in ${label}` : isCurrent ? `van morgen tot ${formatDay(last, today)}` : `in ${label}`}
          </Tile>
          {end !== undefined ? (
            <Tile label={finished ? "Saldo op het einde" : "Verwacht saldo"} value={formatEUR(end)}>
              {account?.name} op {formatDay(last, today)}
            </Tile>
          ) : null}
          {finished ? null : lowest ? (
            <Tile label="Laagste stand" value={formatEUR(lowest.balance)}>
              {lowest.balance < 0 ? (
                <span className="font-medium text-[var(--color-negative)]">onder nul op {formatDay(lowest.day, today)}</span>
              ) : (
                `op ${formatDay(lowest.day, today)}`
              )}
            </Tile>
          ) : (
            <Tile label="Gepland" value={String(planned.length)}>
              {planned.length === 1 ? "eenmalige post" : "eenmalige posten"}
            </Tile>
          )}
        </div>

        {mode === "jaar" ? (
          <YearView year={year} today={today} events={events} balances={balances} levels={levels} />
        ) : (
          <AgendaView
            key={first + mode}
            layout={mode === "week" ? "week" : "month"}
            days={days}
            today={today}
            events={events}
            balances={balances}
            levels={levels}
            account={account?.name ?? null}
            initialDay={picked}
          />
        )}

        {mode === "jaar" && spent.length > 0 ? (
          <WeekdayCard averages={weekdayAverages(totals, spent[0].day, spentThrough)} year={year} />
        ) : null}

        {mode === "maand" && events.length > 0 ? (
          <FoldCard
            id="agenda-lijst"
            title={`Alles in ${label}`}
            summary={`${events.length} ${events.length === 1 ? "post" : "posten"}`}
          >
            <ol className="divide-y divide-border">
              {[...events]
                .sort((a, b) => a.day.localeCompare(b.day))
                .map((e) => (
                  <li key={e.key} className="flex items-baseline gap-3 py-2.5 text-sm">
                    <span className="w-14 shrink-0 tabular-nums text-muted-foreground">
                      {formatDay(e.day, e.day)}
                    </span>
                    <span className="min-w-0 flex-1 truncate" title={e.name}>
                      {e.name}
                      {e.kind === "goal" ? <span className="text-muted-foreground">, spaardoel</span> : null}
                    </span>
                    <span className="shrink-0 font-medium tabular-nums">{formatEUR(e.amount)}</span>
                  </li>
                ))}
            </ol>
          </FoldCard>
        ) : null}

        {first.slice(0, 7) < today.slice(0, 7) ? (
          <p className="max-w-prose text-sm text-muted-foreground">
            Van maanden die voorbij zijn, zie je hier wat je zelf invulde, niet de vaste kosten van toen.
          </p>
        ) : null}
        {mode === "jaar" && !finished && account ? (
          <p className="max-w-prose text-sm text-muted-foreground">
            De verwachte saldo’s tellen alleen wat al vastligt of gepland is, niet je dagelijkse uitgaven.
          </p>
        ) : null}
        <Hint href="/account#herinneringen" action="Herinneringen instellen">
          Krijg ’s ochtends een melding op je gsm als er iets afgaat of als je onder nul dreigt te zakken.
        </Hint>
        <Hint href="/account#agenda-koppeling" action="Agenda koppelen">
          Zet dit ook in Google Agenda, Apple Agenda of Outlook.
        </Hint>
        {!account ? (
          <Hint href="/vermogen" action="Rekening koppelen">
            Koppel je zichtrekening aan je inkomsten en kosten, dan staat bij elke dag wat je nog over hebt.
          </Hint>
        ) : null}
        {undated > 0 ? (
          <Hint href="/#terugkerende-kosten" action="Dag invullen">
            {undated} {undated === 1 ? "vaste post heeft" : "vaste posten hebben"} nog geen dag en{" "}
            {undated === 1 ? "staat" : "staan"} hier niet bij.
          </Hint>
        ) : null}
      </div>
    </div>
  );
}

function Hint({ href, action, children }: { href: string; action: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="max-w-prose text-sm text-muted-foreground">{children}</p>
      <Link href={href} className={buttonVariants({ variant: "outline", size: "sm" })}>
        {action}
      </Link>
    </div>
  );
}
