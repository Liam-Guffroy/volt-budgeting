import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { formatDay, formatEUR } from "@/lib/format";
import { todayKey, type DayKey } from "@/lib/month";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import {
  balanceOn,
  canDrift,
  firstBalanceDay,
  flowsSince,
  movedAfter,
  partsOn,
  WEALTH_KINDS,
  worthOn,
} from "@/lib/wealth";
import { ensureSnapshots } from "@/lib/history";
import { AppHeader } from "../app-header";
import { RollingAmount } from "../rolling-amount";
import { FoldCard } from "../fold-card";
import { withPlanned } from "../beleggen/planned";
import { loadInvestmentRows } from "../beleggen/rows";
import { nextDay, sampleDays, valueAt, valueSeries } from "../beleggen/valuation";
import { ValueChart, type ChartPoint } from "../beleggen/value-chart";
import { loadAccounts } from "./accounts";
import { AutoCard } from "./auto-card";
import { ChangesCard, type AccountChange } from "./changes-card";
import { addMonths } from "@/lib/reserve";
import { GoalsCard } from "./goals-card";
import { AccountEditor, AddAccountForm } from "./forms";

export const metadata = { title: "Vermogen — Volt" };

/** After this many days a balance is called out as old. */
const STALE_DAYS = 45;

const signedEUR = (v: number) => (v > 0.005 ? "+" : "") + formatEUR(v);
const daysBetween = (a: DayKey, b: DayKey) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/**
 * Everything together: the BUX account at live prices plus the balances the
 * user fills in, minus debts. The chart starts at the first balance filled in
 * (or, with only BUX, at its first transaction).
 */
export default async function WealthPage() {
  const userId = await requireUser();
  const today = todayKey();
  await ensureSnapshots(userId);
  const [accounts, imported] = await Promise.all([loadAccounts(userId), loadInvestmentRows(userId)]);
  const { rows: bux, estimated } = await withPlanned(userId, imported);
  const buxFirst = bux.length > 0 ? bux[0].time.slice(0, 10) : null;

  // Before the first balance the total would be BUX alone, and then jump: not
  // a rise in wealth. So the line only starts where the balances do.
  const start = firstBalanceDay(accounts) ?? buxFirst;
  const [buxNow, buxSeries] = await Promise.all([
    bux.length > 0 ? valueAt(userId, bux, null) : null,
    bux.length > 0 && start && start < today
      ? valueSeries(userId, bux, nextDay(start), null, today)
      : null,
  ]);

  const buxValue = buxNow?.total ?? 0;
  const worths = accounts.map((a) => worthOn(a, today));
  const total = worths.reduce((t, v) => t + v, buxValue);
  const debts = accounts.reduce((t, a, i) => (a.kind === "schuld" ? t - worths[i] : t), 0);
  const assets = total + debts;

  const buxOn = new Map(buxSeries?.total.map((p) => [p.day, p.value]));
  const points: ChartPoint[] = (start ? sampleDays(start, today) : []).map((day) => {
    const buxPart = day === today ? buxValue : (buxOn.get(day) ?? 0);
    const parts = partsOn(accounts, day);
    if (buxPart > 0.005) parts.push({ label: "BUX", amount: buxPart });
    return { day, value: parts.reduce((t, p) => t + p.amount, 0), parts };
  });

  // Against a month ago, but only when everything already counted then: an
  // account added since would look like a gain.
  const ref = new Date(`${today}T00:00:00Z`);
  ref.setUTCDate(ref.getUTCDate() - 30);
  const monthAgo = ref.toISOString().slice(0, 10);
  const firsts = [...accounts.map((a) => a.balances[0]?.day ?? null), buxFirst].filter((d) => d !== null);
  const before =
    firsts.length > 0 && firsts.every((d) => d <= monthAgo)
      ? points.filter((p) => p.day <= monthAgo).at(-1)
      : undefined;
  const change = before ? total - before.value : null;

  // The same per account, over a few periods.
  const starts = [1, 3, 12].map((n) => addMonths(today, -n));
  const buxAt = (day: string) => {
    if (!buxFirst || buxFirst > day) return null;
    return buxSeries?.total.findLast((p) => p.day <= day)?.value ?? null;
  };
  const changes: AccountChange[] = [
    ...(buxNow ? [{ name: "BUX", now: buxValue, before: starts.map(buxAt) }] : []),
    ...accounts.map((a, i) => ({
      name: a.name,
      now: worths[i],
      before: starts.map((d) => ((a.balances[0]?.day ?? "9999") <= d ? worthOn(a, d) : null)),
    })),
  ];

  const empty = accounts.length === 0 && bux.length === 0;

  return (
    <div className="page mx-auto max-w-5xl px-4 py-8">
      <AppHeader active="vermogen" />

      <div className="space-y-6">
        {empty ? null : (
          <Card className="p-6">
            <p className="text-sm text-muted-foreground">Totaal vermogen</p>
            <p
              className={cn(
                "mt-1 break-words font-display text-4xl font-bold tracking-tight sm:text-5xl",
                total < 0 ? "text-[var(--color-negative)]" : "text-primary",
              )}
            >
              <RollingAmount intro value={total} />
            </p>
            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-border pt-5 sm:grid-cols-3">
              <div>
                <dt className="text-sm text-muted-foreground">Bezittingen</dt>
                <dd className="text-lg font-semibold tabular-nums">{formatEUR(assets)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Schulden</dt>
                <dd className="text-lg font-semibold tabular-nums">{formatEUR(debts)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Verschil met een maand geleden</dt>
                {change !== null ? (
                  <dd
                    className={cn(
                      "text-lg font-semibold tabular-nums",
                      change > 0.005 && "text-[var(--color-positive)]",
                      change < -0.005 && "text-[var(--color-negative)]",
                    )}
                  >
                    {signedEUR(change)}
                  </dd>
                ) : (
                  <dd className="text-sm">Nog niet te vergelijken</dd>
                )}
              </div>
            </dl>
          </Card>
        )}

        {empty ? null : (
          <FoldCard
            id="vermogen-grafiek"
            title="Vermogen door de tijd"
            description={
              accounts.length > 0
                ? "Alles samen, min je schulden. Een rekening telt mee vanaf het eerste bedrag dat je invulde."
                : "Voorlopig alleen je BUX-rekening. Voeg hieronder je andere rekeningen toe."
            }
          >
            {points.length > 1 ? (
              <ValueChart points={points} valueLabel="Vermogen" name="je vermogen" />
            ) : (
              <p className="text-sm text-muted-foreground">
                De grafiek begint vandaag en groeit vanzelf. Wil je verder terug kijken, vul dan bij je
                rekeningen ook een bedrag van een eerdere datum in.
              </p>
            )}
          </FoldCard>
        )}

        <FoldCard
          id="vermogen-rekeningen"
          title="Je rekeningen"
          description={
            accounts.length > 0
              ? "Tik op een rekening om het saldo bij te werken."
              : "Voeg toe wat je hebt en wat je nog moet betalen. Daarna werk je het saldo af en toe bij."
          }
        >
          {empty ? null : (
            <ul className="mb-6 divide-y divide-border border-b border-border">
              {buxNow ? (
                <li>
                  <Link
                    href="/beleggen"
                    className="flex items-center gap-3 rounded-md py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <AccountLine name="BUX" note={
                        estimated > 0
                          ? `Belegging, met de laatste koersen en ${estimated} geschatte ${estimated === 1 ? "storting" : "stortingen"}`
                          : "Belegging, automatisch met de laatste koersen"
                      } value={buxValue} />
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ) : null}
              {accounts.map((a, i) => {
                const latest = balanceOn(a, today);
                const age = latest ? daysBetween(latest.day, today) : 0;
                const auto = a.flows.some((f) => latest && movedAfter(f, latest.day) && f.day <= today);
                return (
                  <li key={a.id}>
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-md py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                        <AccountLine
                          name={a.name}
                          note={
                            latest
                              ? `${WEALTH_KINDS[a.kind]}, ${latest.day === today ? "vandaag bijgewerkt" : auto || a.yearlyChange ? `${auto ? "saldo" : "waarde"} van ${formatDay(latest.day)}, sindsdien automatisch` : `van ${formatDay(latest.day)}`}`
                              : `${WEALTH_KINDS[a.kind]}, nog geen bedrag`
                          }
                          warning={!auto && !a.yearlyChange && age > STALE_DAYS ? `Al ${age} dagen niet bijgewerkt` : undefined}
                          value={worths[i]}
                        />
                        <ChevronDown
                          aria-hidden
                          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
                        />
                      </summary>
                      <AccountEditor
                        accountId={a.id}
                        name={a.name}
                        debt={a.kind === "schuld"}
                        moved={Math.round(flowsSince(a, today) * 100) / 100}
                        balances={[...a.balances].reverse()}
                        today={today}
                        yearlyChange={canDrift(a.kind) ? (a.yearlyChange ?? null) : undefined}
                      />
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
          <h3 className="mb-3 text-sm font-medium">Rekening of schuld toevoegen</h3>
          <AddAccountForm today={today} />
          {bux.length === 0 ? (
            <p className="mt-4 text-xs text-muted-foreground">
              Heb je BUX? Lees je export in op{" "}
              <Link href="/beleggen" className="text-primary hover:underline">
                Beleggen
              </Link>{" "}
              en die waarde telt hier vanzelf mee.
            </p>
          ) : null}
        </FoldCard>

        {changes.some((c) => c.before.some((b) => b !== null)) ? (
          <ChangesCard rows={changes} periods={["1 maand", "3 maanden", "1 jaar"]} />
        ) : null}

        <GoalsCard userId={userId} accounts={accounts} today={today} />

        {accounts.length > 0 ? (
          <AutoCard userId={userId} accounts={accounts} bux={imported} today={today} />
        ) : null}
      </div>
    </div>
  );
}

function AccountLine({
  name,
  note,
  warning,
  value,
}: {
  name: string;
  note: string;
  warning?: string;
  value: number;
}) {
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{name}</span>
        <span className="block text-xs text-muted-foreground">{note}</span>
        {warning ? <span className="block text-xs text-[var(--color-negative)]">{warning}</span> : null}
      </span>
      <span
        className={cn("shrink-0 font-medium tabular-nums", value < -0.005 && "text-[var(--color-negative)]")}
      >
        {formatEUR(value)}
      </span>
    </>
  );
}
