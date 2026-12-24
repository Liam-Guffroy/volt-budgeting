import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq, gte, lte } from "drizzle-orm";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { db } from "@/db";
import { budgets, oneTimeExpenses } from "@/db/schema";
import { budgetProgress } from "@/lib/budgets";
import { inCategories } from "@/lib/categories";
import { getCategoryLinks } from "@/lib/category-links";
import { formatDay, formatEUR, formatLongDay } from "@/lib/format";
import { ensureSnapshots } from "@/lib/history";
import { loadPlans } from "@/lib/load-plans";
import { loadMoneyAhead } from "@/lib/money-ahead";
import { isMonthKey, monthBounds, todayKey } from "@/lib/month";
import { isDone, overdue, plansBetween } from "@/lib/plans";
import { WATCH_DAYS } from "@/lib/reminders";
import { requireUser } from "@/lib/session";
import { runBalance, upcoming, type UpcomingItem } from "@/lib/upcoming";
import { cn } from "@/lib/utils";
import { addDays } from "@/lib/wealth-rules";
import { AppHeader } from "./app-header";
import { AnimatedList } from "./motion/animated-list";
import { QuickPlan } from "./plans/quick-plan";
import { AppointmentItem, BirthdayItem, PlanRow, TaskItem } from "./plans/rows";

export const metadata: Metadata = { title: "Vandaag — Volt" };

/** How many days after today are listed, and how far ahead birthdays are. */
const AHEAD = 7;
const BIRTHDAYS_AHEAD = 30;

/** The day: what's planned, what's to do, what it costs, and the week after it. */
export default async function TodayPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const userId = await requireUser();
  // The planner used to live here: old links to a month still work.
  const { month } = await searchParams;
  if (isMonthKey(month)) redirect(`/planner?month=${month}`);
  await ensureSnapshots(userId);
  const today = todayKey();
  const through = addDays(today, WATCH_DAYS);
  const { first, last } = monthBounds(today.slice(0, 7));
  const [plans, { input, account, balanceOn }, budgetRows, spent, links] = await Promise.all([
    loadPlans(userId),
    loadMoneyAhead(userId, today, through),
    db.select().from(budgets).where(eq(budgets.userId, userId)),
    db
      .select({ name: oneTimeExpenses.name, amount: oneTimeExpenses.amount })
      .from(oneTimeExpenses)
      .where(and(eq(oneTimeExpenses.userId, userId), gte(oneTimeExpenses.entryDate, first), lte(oneTimeExpenses.entryDate, last))),
    getCategoryLinks(userId),
  ]);

  const now = plansBetween(plans, today, today);
  const birthdays = now.flatMap((p) => (p.kind === "birthday" ? [p] : []));
  const appointments = now.flatMap((p) => (p.kind === "appointment" ? [p] : []));
  const late = overdue(plans.tasks, today);
  const open = [...late, ...now.flatMap((p) => (p.kind === "task" && !isDone(p.task) ? [p.task] : []))];
  const done = plans.tasks.filter((t) => t.doneOn === today && t.repeat === null);
  const undated = plans.tasks.filter((t) => !isDone(t) && t.dueDay === null).length;

  const money = upcoming(input, addDays(today, -1), through).items;
  const todays = money.filter((i) => i.day === today);
  const later = money.filter((i) => i.day > today);
  const balance = balanceOn?.(today) ?? null;
  const low = balance !== null ? runBalance(later, balance).lowest : null;
  const over = budgetProgress(
    budgetRows.map((b) => ({ id: b.id, name: b.name, key: b.key, amount: Number(b.amount) })),
    inCategories(spent.map((s) => ({ name: s.name, amount: Number(s.amount) })), links),
  ).filter((b) => b.state === "over");

  const ahead = plansBetween(plans, addDays(today, 1), addDays(today, AHEAD));
  const days = Array.from({ length: AHEAD }, (_, i) => addDays(today, i + 1))
    .map((day) => ({ day, plans: ahead.filter((p) => p.day === day), money: later.filter((i) => i.day === day && i.kind !== "plan") }))
    .filter((d) => d.plans.length > 0 || d.money.length > 0);
  const soon = plansBetween({ tasks: [], appointments: [], birthdays: plans.birthdays }, addDays(today, AHEAD + 1), addDays(today, BIRTHDAYS_AHEAD));

  return (
    <div className="page mx-auto max-w-5xl px-4 py-8">
      <AppHeader active="vandaag" />
      <p className="-mt-3 mb-6 text-muted-foreground first-letter:uppercase lg:-mt-6">
        {formatLongDay(today)}. {summary(appointments.length, open.length)}
      </p>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          <QuickPlan />

          <Card className="p-5">
            <h2 className="font-display text-lg font-bold">Je dag</h2>
            {birthdays.length + appointments.length > 0 ? (
              <AnimatedList className="mt-1">
                {birthdays.map((p) => (
                  <BirthdayItem key={p.key} birthday={p.birthday} today={today} on={today} />
                ))}
                {appointments.map((p) => (
                  <AppointmentItem key={p.key} appointment={p.appointment} />
                ))}
              </AnimatedList>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Geen afspraken vandaag.</p>
            )}

            <div className="mt-6 flex items-baseline justify-between gap-3">
              <h2 className="font-display text-lg font-bold">Te doen</h2>
              {late.length > 0 ? (
                <span className="text-sm text-[var(--color-negative)]">{late.length} te laat</span>
              ) : null}
            </div>
            {open.length + done.length > 0 ? (
              <AnimatedList className="mt-1">
                {[...open, ...done].map((t) => (
                  <TaskItem key={t.id} task={t} today={today} on={t.dueDay ?? today} />
                ))}
              </AnimatedList>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Niets te doen vandaag.</p>
            )}
            <Link
              href="/taken"
              className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              {undated > 0 ? `Alle taken, ook ${undated} zonder datum` : "Alle taken"}
            </Link>
          </Card>

          <Card className="p-5">
            <h2 className="font-display text-lg font-bold">Komende week</h2>
            {days.length === 0 ? (
              <p className="mt-1 text-sm text-muted-foreground">Nog niets gepland.</p>
            ) : (
              <ol className="mt-3 space-y-4">
                {days.map((d) => (
                  <li key={d.day}>
                    <h3 className="text-sm font-semibold">
                      <Link href={`/agenda?dag=${d.day}`} className="inline-block underline-offset-4 first-letter:uppercase hover:underline">
                        {d.day === addDays(today, 1) ? "morgen" : formatLongDay(d.day)}
                      </Link>
                    </h3>
                    {d.plans.length > 0 ? (
                      <ul>
                        {d.plans.map((p) => (
                          <PlanRow key={p.key} plan={p} today={today} />
                        ))}
                      </ul>
                    ) : null}
                    {d.money.length > 0 ? <MoneyList items={d.money} /> : null}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          <Card className="p-5">
            <h2 className="font-display text-lg font-bold">Geld</h2>
            {balance !== null ? (
              <>
                <p className="mt-2 text-sm text-muted-foreground">{account?.name}</p>
                <p className={cn("font-display text-3xl font-bold tabular-nums", balance < 0 && "text-[var(--color-negative)]")}>
                  {formatEUR(balance)}
                </p>
              </>
            ) : null}
            <div className="mt-3 text-sm">
              {todays.length > 0 ? <MoneyList items={todays} /> : <p className="text-muted-foreground">Vandaag gaat er niets af.</p>}
            </div>
            {low && low.balance < 0 ? (
              <p className="mt-3 rounded-xl bg-muted px-3 py-2 text-sm font-medium text-[var(--color-negative)]">
                Op {formatDay(low.day, today)} kom je {formatEUR(-low.balance)} onder nul.
              </p>
            ) : null}
            {over.map((b) => (
              <p key={b.id} className="mt-3 rounded-xl bg-muted px-3 py-2 text-sm">
                Je zit deze maand over je budget voor {b.name}.
              </p>
            ))}
            <Link href="/planner#one-time-name" className={cn(buttonVariants({ variant: "outline" }), "mt-4 w-full")}>
              Kost toevoegen
            </Link>
          </Card>

          <Card className="p-5">
            <h2 className="font-display text-lg font-bold">Verjaardagen</h2>
            {soon.length > 0 ? (
              <ul className="mt-1">
                {soon.map((p) => (p.kind === "birthday" ? <BirthdayItem key={p.key} birthday={p.birthday} today={today} /> : null))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                {plans.birthdays.length > 0 ? "Geen andere in de komende maand." : "Zet ze erbij en Volt verwittigt je een week vooraf."}
              </p>
            )}
            <Link href="/verjaardagen" className={cn(buttonVariants({ variant: "outline" }), "mt-4 w-full")}>
              {plans.birthdays.length > 0 ? "Alle verjaardagen" : "Verjaardag toevoegen"}
            </Link>
          </Card>
        </div>
      </div>
    </div>
  );
}

function summary(appointments: number, tasks: number): string {
  const parts = [
    appointments > 0 ? `${appointments} ${appointments === 1 ? "afspraak" : "afspraken"}` : "",
    tasks > 0 ? `${tasks} ${tasks === 1 ? "taak" : "taken"}` : "",
  ].filter(Boolean);
  return parts.length > 0 ? `Je hebt ${parts.join(" en ")}.` : "Er staat niets op je planning.";
}

function MoneyList({ items }: { items: UpcomingItem[] }) {
  return (
    <ul className="space-y-1.5 py-1 text-sm">
      {items.map((i, n) => (
        <li key={n} className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-muted-foreground">{i.name}</span>
          <span className={cn("shrink-0 tabular-nums", i.amount > 0 && "text-[var(--color-positive)]")}>
            {i.amount > 0 ? "+" : ""}
            {formatEUR(i.amount)}
          </span>
        </li>
      ))}
    </ul>
  );
}
