import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { wealthAccounts, wealthBalances } from "@/db/schema";
import { Card } from "@/components/ui/card";
import { formatDay, formatEUR } from "@/lib/format";
import { todayKey, type DayKey } from "@/lib/month";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import {
  balanceOn,
  firstBalanceDay,
  partsOn,
  toWealthKind,
  WEALTH_KINDS,
  WEALTH_KIND_KEYS,
  worthOn,
  type WealthAccount,
} from "@/lib/wealth";
import { AppHeader } from "../app-header";
import { loadInvestmentRows } from "../beleggen/rows";
import { nextDay, sampleDays, valueAt, valueSeries } from "../beleggen/valuation";
import { ValueChart, type ChartPoint } from "../beleggen/value-chart";
import { Heading } from "../statistieken/parts";
import { AccountEditor, AddAccountForm } from "./forms";

export const metadata = { title: "Vermogen — Volt" };

/** After this many days a balance is called out as old. */
const STALE_DAYS = 45;

const signedEUR = (v: number) => (v > 0.005 ? "+" : "") + formatEUR(v);
const daysBetween = (a: DayKey, b: DayKey) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

async function loadAccounts(userId: number): Promise<WealthAccount[]> {
  const rows = await db
    .select({
      id: wealthAccounts.id,
      name: wealthAccounts.name,
      kind: wealthAccounts.kind,
      balanceId: wealthBalances.id,
      day: wealthBalances.day,
      amount: wealthBalances.amount,
    })
    .from(wealthAccounts)
    .leftJoin(wealthBalances, eq(wealthBalances.accountId, wealthAccounts.id))
    .where(eq(wealthAccounts.userId, userId))
    .orderBy(asc(wealthAccounts.id), asc(wealthBalances.day));
  const accounts = new Map<number, WealthAccount>();
  for (const r of rows) {
    const a = accounts.get(r.id) ?? { id: r.id, name: r.name, kind: toWealthKind(r.kind), balances: [] };
    accounts.set(r.id, a);
    if (r.balanceId !== null && r.day !== null) {
      a.balances.push({ id: r.balanceId, day: r.day, amount: Number(r.amount) });
    }
  }
  return [...accounts.values()].sort(
    (a, b) => WEALTH_KIND_KEYS.indexOf(a.kind) - WEALTH_KIND_KEYS.indexOf(b.kind) || a.id - b.id,
  );
}

/**
 * Everything together: the BUX account at live prices plus the balances the
 * user fills in, minus debts. The chart starts at the first balance filled in
 * (or, with only BUX, at its first transaction).
 */
export default async function WealthPage() {
  const userId = await requireUser();
  const today = todayKey();
  const [accounts, bux] = await Promise.all([loadAccounts(userId), loadInvestmentRows(userId)]);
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

  const empty = accounts.length === 0 && bux.length === 0;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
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
              {formatEUR(total)}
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
          <Card className="min-w-0 p-6">
            <Heading
              title="Vermogen door de tijd"
              description={
                accounts.length > 0
                  ? "Alles samen, min je schulden. Een rekening telt mee vanaf het eerste bedrag dat je invulde."
                  : "Voorlopig alleen je BUX-rekening. Voeg hieronder je andere rekeningen toe."
              }
            />
            {points.length > 1 ? (
              <ValueChart points={points} valueLabel="Vermogen" name="je vermogen" />
            ) : (
              <p className="text-sm text-muted-foreground">
                De grafiek begint vandaag en groeit vanzelf. Wil je verder terug kijken, vul dan bij je
                rekeningen ook een bedrag van een eerdere datum in.
              </p>
            )}
          </Card>
        )}

        <Card className="min-w-0 p-6">
          <Heading
            title="Je rekeningen"
            description={
              accounts.length > 0
                ? "Tik op een rekening om het saldo bij te werken."
                : "Voeg toe wat je hebt en wat je nog moet betalen. Daarna werk je het saldo af en toe bij."
            }
          />
          {empty ? null : (
            <ul className="mb-6 divide-y divide-border border-b border-border">
              {buxNow ? (
                <li>
                  <Link
                    href="/beleggen"
                    className="flex items-center gap-3 rounded-md py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <AccountLine name="BUX" note="Belegging, automatisch met de laatste koersen" value={buxValue} />
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ) : null}
              {accounts.map((a, i) => {
                const latest = balanceOn(a, today);
                const age = latest ? daysBetween(latest.day, today) : 0;
                return (
                  <li key={a.id}>
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-md py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                        <AccountLine
                          name={a.name}
                          note={
                            latest
                              ? `${WEALTH_KINDS[a.kind]}, ${latest.day === today ? "vandaag bijgewerkt" : `van ${formatDay(latest.day)}`}`
                              : `${WEALTH_KINDS[a.kind]}, nog geen bedrag`
                          }
                          warning={age > STALE_DAYS ? `Al ${age} dagen niet bijgewerkt` : undefined}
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
                        balances={[...a.balances].reverse()}
                        today={today}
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
        </Card>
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
