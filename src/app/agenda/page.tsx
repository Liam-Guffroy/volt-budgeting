import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { savingsGoals } from "@/db/schema";
import { buildAgenda } from "@/lib/agenda";
import { formatDay, formatEUR } from "@/lib/format";
import { loadMoneyAhead } from "@/lib/money-ahead";
import { isDayKey, monthBounds, monthText, todayKey, toMonth } from "@/lib/month";
import { requireUser } from "@/lib/session";
import { addDays } from "@/lib/wealth-rules";
import { monthWhere } from "@/lib/where";
import { AppHeader } from "../app-header";
import { FoldCard } from "../fold-card";
import { MonthNav } from "../month-nav";
import { Tile } from "../statistieken/parts";
import { AgendaView } from "./agenda-view";

export const metadata: Metadata = { title: "Agenda — Volt" };

/**
 * A month on a calendar: fixed costs, incomes, automatic transfers, goals and
 * everything entered or planned by hand, with the balance each day leaves.
 * Something planned is an ordinary one-time entry on a later day, so it counts
 * in its month on every other page too.
 */
export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; dag?: string }>;
}) {
  const userId = await requireUser();
  const params = await searchParams;
  const month = isDayKey(params.dag) ? params.dag.slice(0, 7) : toMonth(params.month);
  const today = todayKey();
  const { first, last } = monthBounds(month);
  // Entries between now and the month too, for the balance it starts with.
  const from = first < today ? first : today;
  const [{ input, account, balanceOn }, goals] = await Promise.all([
    loadMoneyAhead(userId, from, addDays(last, 35)),
    db.select().from(savingsGoals).where(eq(savingsGoals.userId, userId)),
  ]);

  const { events, balances, toPay, toGet, lowest, undated } = buildAgenda(
    input,
    goals.map((g) => ({ ...g, target: Number(g.target) })),
    month,
    today,
    balanceOn,
  );

  const finished = last < today;
  const isCurrent = month === today.slice(0, 7);
  const planned = events.filter((e) => e.once && e.day > today);
  const end = balances[last];
  const label = monthText(month);
  const picked = isDayKey(params.dag)
    ? params.dag
    : isCurrent
      ? today
      : (events.map((e) => e.day).sort()[0] ?? first);

  return (
    <div className="page mx-auto max-w-5xl px-4 py-8">
      <AppHeader active="agenda" where={monthWhere(month, "/agenda")} />
      <div className="mb-6 flex justify-center sm:justify-start">
        <MonthNav month={month} basePath="/agenda" />
      </div>

      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Tile label={finished ? "Uitgegeven" : "Nog te betalen"} value={formatEUR(-toPay || 0)}>
            {finished ? "aan eenmalige kosten" : isCurrent ? `van morgen tot ${formatDay(last, today)}` : `in ${label}`}
          </Tile>
          <Tile label={finished ? "Ontvangen" : "Nog te ontvangen"} value={formatEUR(toGet)}>
            {finished ? "aan eenmalig inkomen" : isCurrent ? `van morgen tot ${formatDay(last, today)}` : `in ${label}`}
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

        <AgendaView
          key={month}
          month={month}
          today={today}
          events={events}
          balances={balances}
          account={account?.name ?? null}
          initialDay={picked}
        />

        {events.length > 0 ? (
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

        {finished ? (
          <p className="text-sm text-muted-foreground">
            Deze maand is voorbij. Je ziet hier wat je zelf invulde, niet de vaste kosten van toen.
          </p>
        ) : null}
        <Hint href="/account#herinneringen" action="Herinneringen instellen">
          Krijg ’s ochtends een melding op je gsm als er iets afgaat of als je onder nul dreigt te zakken.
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
