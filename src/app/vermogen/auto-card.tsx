import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { expenses, wealthMovements, wealthRules } from "@/db/schema";
import { Card } from "@/components/ui/card";
import { frequencyLabel } from "@/lib/budget";
import type { InvestmentRow } from "@/lib/bux";
import { formatDay, formatEUR } from "@/lib/format";
import type { DayKey } from "@/lib/month";
import { buildPortfolio } from "@/lib/portfolio";
import type { WealthAccount } from "@/lib/wealth";
import { addDays, monthlyDays, needsDueDate, nextOccurrence } from "@/lib/wealth-rules";
import { listIncomes } from "@/lib/incomes";
import { lastPlan } from "../beleggen/planned";
import { dayLabel } from "../day-select";
import { FoldCard } from "../fold-card";
import { LinkForm, RuleForm, StopRule, UndoMovement, type Rule } from "./auto-forms";

const SUMMARY =
  "flex cursor-pointer list-none items-center gap-3 rounded-md py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden";

function Chevron() {
  return (
    <ChevronDown
      aria-hidden
      className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
    />
  );
}

/** Which account follows the budget, the automatic transfers, and what they did. */
export async function AutoCard({
  userId,
  accounts,
  bux,
  today,
}: {
  userId: number;
  accounts: WealthAccount[];
  /** The imported BUX rows. */
  bux: InvestmentRow[];
  today: DayKey;
}) {
  const [costRows, ruleRows, moves, incomes] = await Promise.all([
    db.select().from(expenses).where(eq(expenses.userId, userId)).orderBy(asc(expenses.position), asc(expenses.id)),
    db.select().from(wealthRules).where(eq(wealthRules.userId, userId)).orderBy(asc(wealthRules.id)),
    db
      .select()
      .from(wealthMovements)
      .where(eq(wealthMovements.userId, userId))
      .orderBy(desc(wealthMovements.day), desc(wealthMovements.id))
      .limit(30),
    listIncomes(userId),
  ]);

  const linked = accounts.find((a) => a.linkedFrom) ?? null;
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  const options = accounts.map((a) => ({ id: a.id, name: a.name }));
  const costs = costRows.map((c) => ({ id: c.id, name: c.name, amount: Number(c.amount), frequency: c.frequency,
    next: c.payDay
      ? monthlyDays(c.payDay, addDays(today, -1), addDays(today, 62))[0]
      : c.nextDue
        ? nextOccurrence(c.nextDue, c.frequency, addDays(today, -1))
        : today,
  }));
  const rules: Rule[] = ruleRows.map((r) => {
    const cost = costs.find((c) => c.id === r.expenseId);
    return {
      id: r.id,
      expenseId: r.expenseId,
      name: cost?.name ?? r.name,
      amount: cost?.amount ?? Number(r.amount),
      frequency: cost?.frequency ?? r.frequency,
      fromAccountId: r.fromAccountId,
      toAccountId: r.toAccountId,
      toBux: r.toBux,
      split: r.split ?? [],
      startDay: r.startDay,
    };
  });
  const free = costs.filter((c) => !rules.some((r) => r.expenseId === c.id));
  const undated = linked
    ? costRows.filter((c) => needsDueDate(c) && !rules.some((r) => r.expenseId === c.id)).map((c) => c.name)
    : [];

  const dayless = linked
    ? [
        ...incomes
          .filter((i) => !i.payDay)
          .map((i) => `${i.name} (${dayLabel(linked.incomeDay ?? 1)})`),
        ...costRows
          .filter((c) => c.frequency === "monthly" && !c.payDay && !rules.some((r) => r.expenseId === c.id))
          .map((c) => `${c.name} (${dayLabel(linked.costsDay ?? 1)})`),
      ]
    : [];

  // Shares you hold first, plus any a transfer still buys.
  const plan = lastPlan(bux);
  const assets = buildPortfolio(bux)
    .positions.filter(
      (p) =>
        p.open ||
        plan.some((x) => x.assetId === p.assetId) ||
        rules.some((r) => r.split.some((x) => x.assetId === p.assetId)),
    )
    .map((p) => ({ assetId: p.assetId, name: p.name }))
    .sort(
      (a, b) =>
        Number(plan.some((x) => x.assetId === b.assetId)) - Number(plan.some((x) => x.assetId === a.assetId)),
    );
  const shared = { accounts: options, linkedId: linked?.id ?? null, assets, plan, today };

  const place = (id: number | null, toBux = false) => (toBux ? "BUX" : id ? (names.get(id) ?? null) : null);
  const route = (from: string | null, to: string | null) =>
    from && to ? `${from} naar ${to}` : to ? `naar ${to}` : from ? `van ${from}` : "";

  return (
    <FoldCard
      id="vermogen-automatisch"
      title="Automatisch bijwerken"
      description="Laat je saldo's vanzelf meelopen met je budget."
    >

      <section>
        <h3 className="text-sm font-medium">Rekening van je budget</h3>
        <p className="mb-3 mt-1 text-sm text-muted-foreground">
          Kosten en inkomsten die je in de planner toevoegt, tellen meteen mee op deze rekening. Vaste
          inkomsten en kosten tellen mee op hun eigen dag, die je bij elk ervan instelt in de{" "}
          <Link href="/planner" className="text-primary hover:underline">
            planner
          </Link>
          .
        </p>
        <LinkForm
          key={linked?.id ?? 0}
          accounts={accounts.filter((a) => a.kind !== "schuld").map((a) => ({ id: a.id, name: a.name }))}
          linkedId={linked?.id ?? null}
        />
        {dayless.length > 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">
            Nog geen eigen dag gekozen, telt voorlopig mee op: {dayless.join(", ")}.
          </p>
        ) : null}
        {undated.length > 0 ? (
          <p className="mt-3 text-xs text-muted-foreground">
            Telt nog niet mee, want er is geen datum ingevuld: {undated.join(", ")}.
          </p>
        ) : null}
      </section>

      <section className="mt-6 border-t border-border pt-5">
        <h3 className="text-sm font-medium">Automatische overschrijvingen</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Bijvoorbeeld pensioensparen elke 1e van de maand, of een vast bedrag naar BUX.
        </p>
        <ul className="mt-2 divide-y divide-border border-b border-border">
          {rules.map((r) => (
            <li key={r.id}>
              <details className="group">
                <summary className={SUMMARY}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{r.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {frequencyLabel(r.frequency)}, {route(place(r.fromAccountId), place(r.toAccountId, r.toBux))}.
                      Volgende keer {formatDay(nextOccurrence(r.startDay, r.frequency, today))}.
                    </span>
                  </span>
                  <span className="shrink-0 font-medium tabular-nums">{formatEUR(r.amount)}</span>
                  <Chevron />
                </summary>
                <div className="space-y-3 pb-4 pt-2">
                  <RuleForm rule={r} costs={costs.filter((c) => c.id === r.expenseId || free.includes(c))} {...shared} />
                  <StopRule id={r.id} name={r.name} />
                </div>
              </details>
            </li>
          ))}
          <li>
            <details className="group">
              <summary className={SUMMARY}>
                <span className="flex-1 text-sm font-medium text-primary">Overschrijving toevoegen</span>
                <Chevron />
              </summary>
              <div className="pb-4 pt-2">
                <RuleForm key={`${linked?.id}:${free.map((c) => c.id).join()}`} costs={free} {...shared} />
              </div>
            </details>
          </li>
        </ul>
      </section>

      {moves.length > 0 ? (
        <details className="group mt-2">
          <summary className={SUMMARY}>
            <span className="flex-1 text-sm font-medium">Laatste automatische bewegingen</span>
            <Chevron />
          </summary>
          <p className="text-xs text-muted-foreground">Ging er een niet door? Maak ze ongedaan met het kruisje.</p>
          <ul className="mt-1 max-h-80 divide-y divide-border overflow-y-auto overflow-x-hidden">
            {moves.map((m) => (
              <li key={m.id} className="flex items-center gap-3 py-1.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{m.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {[formatDay(m.day), route(place(m.fromAccountId), place(m.toAccountId, m.toBux))]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </span>
                <span className="font-medium tabular-nums">{formatEUR(Number(m.amount))}</span>
                <UndoMovement id={m.id} label={`${m.name} van ${formatDay(m.day)}`} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </FoldCard>
  );
}
