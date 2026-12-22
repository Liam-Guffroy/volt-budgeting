import { and, asc, desc, eq, inArray, sql, sum } from "drizzle-orm";
import { db } from "@/db";
import { expenses, monthSnapshots, oneTimeExpenses, settlements, type SnapshotExpense } from "@/db/schema";
import { monthlyEquivalent } from "@/lib/budget";
import { formatDay, formatEUR } from "@/lib/format";
import { currentMonth, type MonthKey } from "@/lib/month";
import { openBalances, transfersFor } from "@/lib/settle";
import { ConfirmForm } from "../confirm-form";
import { FoldCard } from "../fold-card";
import { ShowMore } from "../show-more";
import { settle, undoSettle } from "./actions";
import { SettleButton } from "./settle-button";

const SHOWN = 6;

/**
 * Who owes whom for the costs marked as shared: all of them since the start,
 * minus what was paid back, so nothing gets lost between months. Lists the
 * viewed month's. A shared fixed cost counts every month from the one it was
 * marked in, as its monthly amount. Only entries someone marked as shared are shown by name.
 */
export async function SettleCard({
  userId,
  members,
  month,
  monthLabel,
}: {
  userId: number;
  members: { id: number; name: string }[];
  month: MonthKey;
  monthLabel: string;
}) {
  const ids = members.map((m) => m.id);
  const now = currentMonth();
  const shared = and(inArray(oneTimeExpenses.userId, ids), eq(oneTimeExpenses.shared, true));
  const [totals, rows, paidBack, running, frozen] = await Promise.all([
    db
      .select({ userId: oneTimeExpenses.userId, total: sum(oneTimeExpenses.amount) })
      .from(oneTimeExpenses)
      .where(shared)
      .groupBy(oneTimeExpenses.userId),
    db
      .select()
      .from(oneTimeExpenses)
      .where(and(shared, eq(oneTimeExpenses.month, month)))
      .orderBy(desc(oneTimeExpenses.entryDate), desc(oneTimeExpenses.id)),
    db
      .select()
      .from(settlements)
      .where(and(inArray(settlements.fromUserId, ids), inArray(settlements.toUserId, ids)))
      .orderBy(desc(settlements.day), desc(settlements.id)),
    db
      .select()
      .from(expenses)
      .where(and(inArray(expenses.userId, ids), eq(expenses.shared, true)))
      .orderBy(asc(expenses.position), asc(expenses.id)),
    // Finished months: what was shared then, at the price of then.
    db.execute<{ user_id: number; month: MonthKey; cost: SnapshotExpense }>(sql`
      select s.user_id, s.month, e.cost
      from ${monthSnapshots} s, jsonb_array_elements(s.expenses) as e(cost)
      where s.user_id in ${ids} and s.month < ${now} and e.cost->>'shared' = 'true'`),
  ]);

  const fixed = [
    ...frozen.rows.map((r) => ({ userId: r.user_id, month: r.month, ...r.cost })),
    ...running.map((r) => ({
      userId: r.userId,
      month: now,
      name: r.name,
      amount: Number(r.amount),
      frequency: r.frequency,
    })),
  ].map((r) => ({ ...r, monthly: Math.round(monthlyEquivalent(r) * 100) / 100 }));
  const paid = new Map(totals.map((t) => [t.userId, Number(t.total)]));
  for (const f of fixed) paid.set(f.userId, (paid.get(f.userId) ?? 0) + f.monthly);

  const nameOf = (id: number) => (id === userId ? "jij" : (members.find((m) => m.id === id)?.name ?? "iemand"));
  const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const transfers = transfersFor(
    openBalances(
      ids,
      paid,
      paidBack.map((s) => ({ from: s.fromUserId, to: s.toUserId, amount: Number(s.amount) })),
    ),
  );
  const lines = [
    ...fixed
      .filter((f) => f.month === month)
      .sort((a, b) => b.monthly - a.monthly)
      .map((f, i) => ({
        key: `f${i}`,
        name: f.name,
        amount: f.monthly,
        userId: f.userId,
        when: f.frequency === "monthly" ? "Vaste kost" : "Vaste kost, omgerekend per maand",
      })),
    ...rows.map((r) => ({
      key: `e${r.id}`,
      name: r.name,
      amount: Number(r.amount),
      userId: r.userId,
      when: formatDay(r.entryDate),
    })),
  ];
  const monthTotal = lines.reduce((t, r) => t + r.amount, 0);
  const never = totals.length === 0 && fixed.length === 0;

  const item = (r: (typeof lines)[number]) => (
    <li key={r.key} className="flex items-baseline justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{r.name}</p>
        <p className="text-xs text-muted-foreground">
          {r.when}, betaald door {r.userId === userId ? "jou" : nameOf(r.userId)}
        </p>
      </div>
      <p className="shrink-0 text-sm font-medium tabular-nums">{formatEUR(r.amount)}</p>
    </li>
  );

  return (
    <FoldCard
      id="samen-verrekenen"
      title="Verrekenen"
      description="Kosten die iemand voor iedereen betaalde, gelijk verdeeld."
      summary={transfers.length > 0 ? formatEUR(transfers.reduce((t, x) => t + x.amount, 0)) : undefined}
    >
      {never ? (
        <p className="max-w-prose text-sm text-muted-foreground">
          Vink op de planner “Gedeeld” aan bij een vaste of eenmalige kost die je voor het huishouden betaalt. Hier zie je dan wie
          nog hoeveel aan wie moet. Alleen die gedeelde kosten zijn zichtbaar voor elkaar.
        </p>
      ) : (
        <div className="space-y-6">
          {transfers.length === 0 ? (
            <p className="text-sm font-medium text-[var(--color-positive)]">Alles is verrekend.</p>
          ) : (
            <ul className="divide-y divide-border">
              {transfers.map((t) => (
                <li
                  key={`${t.from}-${t.to}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <p>
                    {capital(nameOf(t.from))} moet{" "}
                    <span className="font-semibold tabular-nums">{formatEUR(t.amount)}</span> aan{" "}
                    {t.to === userId ? "jou" : nameOf(t.to)}
                  </p>
                  {t.from === userId || t.to === userId ? (
                    <form action={settle}>
                      <input type="hidden" name="from" value={t.from} />
                      <input type="hidden" name="to" value={t.to} />
                      <input type="hidden" name="amount" value={t.amount} />
                      <SettleButton />
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          <div>
            <h3 className="mb-1 flex justify-between gap-3 text-sm font-medium text-muted-foreground">
              <span>Gedeeld in {monthLabel}</span>
              <span className="tabular-nums">{formatEUR(monthTotal)}</span>
            </h3>
            {lines.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">Geen gedeelde kosten in {monthLabel}.</p>
            ) : (
              <>
                <ul className="divide-y divide-border">{lines.slice(0, SHOWN).map(item)}</ul>
                <ShowMore count={lines.length - SHOWN}>
                  <ul className="divide-y divide-border border-t border-border">{lines.slice(SHOWN).map(item)}</ul>
                </ShowMore>
              </>
            )}
          </div>

          {paidBack.length > 0 ? (
            <details className="group">
              <summary className="w-fit cursor-pointer text-sm text-muted-foreground hover:text-foreground pointer-coarse:py-3">
                Al terugbetaald
              </summary>
              <ul className="mt-2 divide-y divide-border">
                {paidBack.slice(0, 50).map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                    <span>
                      {formatDay(s.day)}: {nameOf(s.fromUserId)} aan{" "}
                      {s.toUserId === userId ? "jou" : nameOf(s.toUserId)},{" "}
                      <span className="tabular-nums">{formatEUR(Number(s.amount))}</span>
                    </span>
                    {s.fromUserId === userId || s.toUserId === userId ? (
                      <ConfirmForm
                        action={undoSettle}
                        id={s.id}
                        label="Terugdraaien"
                        question="Deze terugbetaling schrappen? Het bedrag staat dan weer open."
                        confirmLabel="Ja, schrappen"
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      )}
    </FoldCard>
  );
}
