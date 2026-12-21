import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { investmentRows } from "@/db/schema";
import { Card } from "@/components/ui/card";
import type { InvestmentRow } from "@/lib/bux";
import { formatDay, formatEUR } from "@/lib/format";
import { todayKey } from "@/lib/month";
import { buildPortfolio, isCash, kindOf, listed, type RowKind } from "@/lib/portfolio";
import type { CategoryStat } from "@/lib/stats";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { AppHeader } from "../app-header";
import { BarList } from "../statistieken/bar-list";
import { CategoryPie, pieColor } from "../statistieken/category-pie";
import { Heading, Tile } from "../statistieken/parts";
import { ClearForm, ImportForm, PeriodPicker, SymbolForm } from "./forms";
import { nextDay, periodReturn, previousDay, valueAt, valueSeries } from "./valuation";
import { ValueChart } from "./value-chart";
import { StackedColumns, type StackColumn, type StackSeries } from "./stacked-columns";
import { HoldingRow, SoldItem } from "./holding-row";

export const metadata = { title: "Beleggen — Volt" };

const quantity = new Intl.NumberFormat("nl-BE", { maximumFractionDigits: 4 });
const percent = new Intl.NumberFormat("nl-BE", {
  style: "percent",
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});
const clock = new Intl.DateTimeFormat("nl-BE", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Brussels",
});
const wholeEUR = new Intl.NumberFormat("nl-BE", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});
const signedEUR = (n: number) => (n > 0.005 ? "+" : "") + formatEUR(n);
const tone = (n: number) =>
  n > 0.005
    ? "text-[var(--color-positive)]"
    : n < -0.005
      ? "text-[var(--color-negative)]"
      : undefined;

const KIND_LABELS: Record<RowKind, string> = {
  deposit: "Storting",
  withdrawal: "Opname",
  buy: "Aankoop",
  sell: "Verkoop",
  dividend: "Dividend",
  interest: "Rente",
  fee: "Kosten",
  tax: "Beurstaks",
  corporate: "Bedrijfsactie",
  bonus: "Bonus",
  other: "Overig",
};

const FILTERS: { key: string; label: string; kinds: RowKind[] | null }[] = [
  { key: "alles", label: "Alles", kinds: null },
  { key: "aankopen", label: "Aankopen", kinds: ["buy"] },
  { key: "verkopen", label: "Verkopen", kinds: ["sell"] },
  { key: "stortingen", label: "Stortingen", kinds: ["deposit", "withdrawal"] },
  { key: "dividend", label: "Dividend en rente", kinds: ["dividend", "interest"] },
  { key: "kosten", label: "Kosten en taks", kinds: ["fee", "tax"] },
];

const SHOWN = 60;
/** Sold holdings shown before "Toon nog …"; about as tall as "Per jaar". */
const SOLD_SHOWN = 6;

/** Quick periods; anything else is picked with the two date fields. */
function PRESETS(today: string) {
  const y = Number(today.slice(0, 4));
  const yearAgo = `${y - 1}${today.slice(4)}`;
  return [
    { key: "alles", label: "Alles", phrase: "sinds je begon", van: undefined, tot: undefined },
    { key: "jaar", label: "Dit jaar", phrase: "dit jaar", van: `${y}-01-01`, tot: undefined },
    { key: "12m", label: "12 maanden", phrase: "in 12 maanden", van: nextDay(yearAgo), tot: undefined },
    {
      key: "vorig",
      label: "Vorig jaar",
      phrase: `in ${y - 1}`,
      van: `${y - 1}-01-01`,
      tot: `${y - 1}-12-31`,
    },
  ] as { key: string; label: string; phrase: string; van?: string; tot?: string }[];
}

const n = (s: string | null) => (s === null ? null : Number(s));

function label(r: InvestmentRow): string {
  if (r.type === "Subscription Fee") return "Abonnement";
  if (r.type === "Trading Fee") return "Transactiekost";
  if (r.transfer === "ASSET_DEPOSIT") return "Aandelen ontvangen";
  return KIND_LABELS[kindOf(r)];
}

/**
 * An overview of a BUX Zero account from its transaction export, over a
 * period of your choice (everything by default): what it's worth, what went
 * in, the result, holdings, dividends, costs and what was sold. Values come
 * from live prices, or closing prices for a date in the past.
 */
export default async function InvestingPage({
  searchParams,
}: {
  searchParams: Promise<{ soort?: string; alle?: string; van?: string; tot?: string }>;
}) {
  const userId = await requireUser();
  const params = await searchParams;
  const dbRows = await db
    .select()
    .from(investmentRows)
    .where(eq(investmentRows.userId, userId))
    .orderBy(asc(investmentRows.occurredAt));

  const rows: InvestmentRow[] = dbRows.map((r) => ({
    time: r.occurredAt,
    category: r.category,
    type: r.type,
    transfer: r.transfer,
    amount: Number(r.amount),
    currency: r.currency,
    cashBalance: n(r.cashBalance),
    assetId: r.assetId,
    assetName: r.assetName,
    quantity: n(r.quantity),
    price: n(r.price),
    assetCurrency: r.assetCurrency,
    profitLoss: n(r.profitLoss),
    description: r.description,
  }));

  if (rows.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <AppHeader active="beleggen" />
        <Card className="p-6">
          <Heading
            title="Je BUX-overzicht"
            description="Lees de transactie-export van BUX Zero in voor een overzicht van wat je inlegde, wat je bezit, dividend en kosten."
          />
          <ol className="mb-6 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Open de BUX-app en ga naar je profiel.</li>
            <li>Kies het overzicht van je transacties en exporteer het als CSV.</li>
            <li>Zet het bestand op dit toestel en kies het hieronder.</li>
          </ol>
          <ImportForm />
          <p className="mt-4 text-xs text-muted-foreground">
            Later een nieuwere export inlezen kan altijd: wat er al stond, wordt overgeslagen.
          </p>
        </Card>
      </div>
    );
  }

  // ── The period ────────────────────────────────────────────────────────
  const today = todayKey();
  const first = rows[0].time.slice(0, 10);
  const day = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  let from = day(params.van);
  let to = day(params.tot);
  if (to && to >= today) to = null;
  if (from && from <= first) from = null;
  if (from && to && from > to) [from, to] = [to, from];
  const end = to ?? today;
  const periodStart = from ?? first;
  const preset = PRESETS(today).find((x) => x.van === (from ?? undefined) && x.tot === (to ?? undefined));
  const periodLabel = !from && !to
    ? "sinds je begon"
    : preset && preset.key !== "alles"
      ? preset.phrase
      : `van ${formatDay(periodStart)} tot ${to ? formatDay(to) : "nu"}`;

  const [start, now, { total: series, perAsset }] = await Promise.all([
    from ? valueAt(userId, rows, previousDay(from)) : null,
    valueAt(userId, rows, to),
    valueSeries(userId, rows, from, to, today),
  ]);
  // The chart's last point is the same moment as the headline: live prices.
  if (!to && series.length > 0) series[series.length - 1].value = now.total;
  if (!to) {
    for (const h of now.holdings) {
      const line = perAsset.get(h.assetId);
      if (line && line.length > 0) line[line.length - 1].value = h.value;
    }
  }
  const inPeriod = (r: InvestmentRow) => (!from || r.time >= from) && (!to || r.time < nextDay(to));
  const periodRows = rows.filter(inPeriod);
  const flows = buildPortfolio(periodRows);
  const netIn = flows.deposited - flows.withdrawn;
  const startTotal = start?.total ?? 0;
  const result = now.total - startTotal - netIn;
  const ret = periodReturn(
    startTotal,
    result,
    periodRows
      .filter((r) => isCash(r) && (kindOf(r) === "deposit" || kindOf(r) === "withdrawal"))
      .map((r) => ({ time: r.time, amount: r.amount })),
    periodStart,
    end,
  );

  // Per share over the period: value at the end − value at the start − what
  // was bought + what was sold in between.
  const startValue = new Map(start?.holdings.map((h) => [h.assetId, h.value]) ?? []);
  const moved = new Map(flows.positions.map((x) => [x.assetId, x]));
  const periodGain = (assetId: string, endValue: number) =>
    endValue -
    (startValue.get(assetId) ?? 0) -
    (moved.get(assetId)?.bought ?? 0) +
    (moved.get(assetId)?.sold ?? 0);

  const holdings = [...now.holdings]
    .map((h) => ({
      ...h,
      gain: from ? periodGain(h.assetId, h.value) : h.value - h.cost,
      // What was in it during the period: its value at the start plus buys.
      base: from
        ? (startValue.get(h.assetId) ?? 0) + (moved.get(h.assetId)?.bought ?? 0)
        : h.cost,
    }))
    .sort((a, b) => b.value - a.value);
  const holdingsGain = holdings.reduce((t, h) => t + h.gain, 0);
  const guessed = holdings.filter((h) => h.source !== "koers");
  const unrealized = now.holdingsValue - now.state.openCost;
  const sold = flows.positions
    .filter((x) => x.sold > 0)
    .map((x) => ({
      ...x,
      // Within a period: what the sale brought beyond the value at the start
      // and what was bought since; over everything: BUX's own figure.
      gain: from
        ? periodGain(x.assetId, now.holdings.find((h) => h.assetId === x.assetId)?.value ?? 0)
        : x.realized,
    }))
    .filter((x) => !from || !now.holdings.some((h) => h.assetId === x.assetId))
    .sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain));
  // A sold holding's line, cut a week after its last sale (not flat at 0 until today).
  const soldLine = (assetId: string) => {
    const line = perAsset.get(assetId) ?? [];
    let lastHeld = -1;
    line.forEach((p, i) => {
      if (p.value > 0) lastHeld = i;
    });
    const weekly =
      line.length > 1 && Date.parse(line[1].day) - Date.parse(line[0].day) > 2 * 86400000;
    return line.slice(0, lastHeld + (weekly ? 2 : 8));
  };
  const soldItem = (x: (typeof sold)[number]) => (
    <SoldItem
      key={x.assetId}
      label={x.name}
      points={soldLine(x.assetId)}
      investedLabel={from ? "Start + ingelegd" : "Ingelegd"}
      summary={
        <>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{x.name}</span>
            <span className="block text-xs text-muted-foreground">
              verkocht voor {formatEUR(x.sold)}
              {x.open ? ", deels nog in bezit" : ""}
            </span>
          </span>
          <span className={cn("text-sm font-medium tabular-nums", tone(x.gain))}>
            {signedEUR(x.gain)}
          </span>
        </>
      }
    />
  );
  const costs = flows.subscriptionFees + flows.tradingFees;
  const income = flows.dividends + flows.interest;
  const bucketFrom = (from ?? first).slice(0, 7);
  const bucketTo = (to ?? today).slice(0, 7);
  // Series 0 dividend (with who paid), 1 interest.
  const dividendColumns = buckets(periodRows, bucketFrom, bucketTo, (r, kind) =>
    kind === "dividend"
      ? { series: 0, amount: r.amount, name: r.assetName || "Onbekend" }
      : kind === "interest"
        ? { series: 1, amount: r.amount }
        : null,
  );
  // Series 0 subscription, 1 trading fees, 2 TOB; costs are negative rows.
  const costColumns = buckets(periodRows, bucketFrom, bucketTo, (r, kind) =>
    kind === "fee"
      ? { series: r.type === "Subscription Fee" ? 0 : 1, amount: -r.amount }
      : kind === "tax"
        ? { series: 2, amount: -r.amount }
        : null,
  );
  // Series 0 deposits, 1 bonus. Withdrawals are not stacked on top (that
  // would add them); the card names them in words instead.
  const depositColumns = buckets(periodRows, bucketFrom, bucketTo, (r, kind) =>
    kind === "deposit" ? { series: 0, amount: r.amount } : kind === "bonus" ? { series: 1, amount: r.amount } : null,
  );
  const depositCount = periodRows.filter((r) => isCash(r) && kindOf(r) === "deposit").length;
  const depositPeriods = depositColumns.filter((c) => c.values[0] > 0);
  const biggestPeriod = depositPeriods.reduce<StackColumn | null>(
    (best, c) => (!best || c.values[0] > best.values[0] ? c : best),
    null,
  );
  const allCosts = costs + flows.tax;
  const costBy: CategoryStat[] = [
    { label: "Abonnement", total: flows.subscriptionFees },
    { label: "Transactiekosten", total: flows.tradingFees },
    { label: "Beurstaks (TOB)", total: flows.tax },
  ].map((x) => ({
    ...x,
    count: 1,
    share: allCosts > 0 ? x.total / allCosts : 0,
    other: false,
    previous: null,
  }));
  const dividendBy: CategoryStat[] = [...flows.positions.values()]
    .filter((x) => x.dividends > 0.005)
    .sort((a, b) => b.dividends - a.dividends)
    .map((x) => ({
      label: x.name,
      total: x.dividends,
      count: 1,
      share: flows.dividends > 0 ? x.dividends / flows.dividends : 0,
      other: false,
      previous: null,
    }));
  if (flows.interest > 0.005) {
    dividendBy.push({
      label: "Rente op je cash",
      total: flows.interest,
      count: 1,
      share: 0,
      other: false,
      previous: null,
    });
    dividendBy.sort((a, b) => b.total - a.total);
  }
  for (const x of dividendBy) x.share = income > 0 ? x.total / income : 0;
  const years = now.state.years.filter(
    (y) => y.year >= periodStart.slice(0, 4) && y.year <= end.slice(0, 4),
  );

  // The donut: the six largest holdings by value, the rest folded together.
  const top = holdings.slice(0, 6);
  const rest = holdings.slice(6);
  const share = (v: number) => (now.holdingsValue > 0 ? v / now.holdingsValue : 0);
  const restValue = rest.reduce((t, x) => t + x.value, 0);
  const slices: CategoryStat[] = [
    ...top.map((x) => ({
      label: x.name,
      total: x.value,
      count: 1,
      share: share(x.value),
      other: false,
      previous: null,
    })),
    ...(rest.length > 0
      ? [
          {
            label: `Overige (${rest.length})`,
            total: restValue,
            count: rest.length,
            share: share(restValue),
            other: true,
            previous: null,
          },
        ]
      : []),
  ];

  const filter = FILTERS.find((f) => f.key === params.soort) ?? FILTERS[0];
  const history = periodRows
    .filter(listed)
    .filter((r) => !filter.kinds || filter.kinds.includes(kindOf(r)))
    .reverse();
  const showAll = params.alle === "1";
  const shown = showAll ? history : history.slice(0, SHOWN);
  const query = (extra: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    const all = { van: from ?? undefined, tot: to ?? undefined, ...extra };
    for (const [k, v] of Object.entries(all)) if (v) q.set(k, v);
    const s = q.toString();
    return `/beleggen${s ? `?${s}` : ""}`;
  };
  const href = (soort: string, alle?: boolean) =>
    `${query({ soort: soort === "alles" ? undefined : soort, alle: alle ? "1" : undefined })}#transacties`;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <AppHeader active="beleggen" />

      <div className="space-y-6">
        <Card className="p-6">
          <p className="text-sm text-muted-foreground">
            {to ? `Totale waarde op ${formatDay(to)}` : "Totale waarde"}
          </p>
          <p className="mt-1 font-display text-5xl font-bold tracking-tight text-primary">
            {formatEUR(now.total)}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {formatEUR(now.holdingsValue)} in aandelen en fondsen, {formatEUR(now.cash)} cash.{" "}
            {now.priceTime
              ? to
                ? `Slotkoersen van ${formatDay(to)}.`
                : `Koersen van ${clock.format(new Date(now.priceTime * 1000))}.`
              : "Er konden geen koersen opgehaald worden."}
            {guessed.length > 0
              ? ` Zonder koers (aan de laatste transactieprijs): ${guessed.map((h) => h.name).join(", ")}.`
              : ""}
          </p>

          <div className="mt-6 border-t border-border pt-5">
            <PeriodPicker
              today={today}
              first={first}
              from={from}
              to={to}
              presets={PRESETS(today).map(({ key, label, van, tot }) => ({
                key,
                label,
                href: query({ van, tot }),
                active: preset?.key === key,
              }))}
            />
          </div>

          <dl className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div>
              <dt className="text-sm text-muted-foreground">
                {from ? `Waarde op ${formatDay(previousDay(from))}` : "Begonnen op"}
              </dt>
              <dd className="mt-0.5 text-xl font-semibold tabular-nums">
                {from ? formatEUR(startTotal) : formatDay(first)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Netto ingelegd</dt>
              <dd className="mt-0.5 text-xl font-semibold tabular-nums">{formatEUR(netIn)}</dd>
              {flows.bonus > 0 ? (
                <dd className="text-xs text-muted-foreground">plus {formatEUR(flows.bonus)} bonus</dd>
              ) : null}
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">
                {to ? `Waarde op ${formatDay(to)}` : "Waarde nu"}
              </dt>
              <dd className="mt-0.5 text-xl font-semibold tabular-nums">{formatEUR(now.total)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Resultaat {periodLabel}</dt>
              <dd className={cn("mt-0.5 text-xl font-semibold tabular-nums", tone(result))}>
                {signedEUR(result)}
              </dd>
              {ret !== null ? (
                <dd className={cn("text-xs", tone(result))}>{percent.format(ret)}</dd>
              ) : null}
            </div>
          </dl>
          <p className="mt-4 text-xs text-muted-foreground">
            Resultaat = waarde op het einde − waarde bij de start − wat je inlegde. Dividend, rente,
            kosten en taks zitten erin. Het percentage houdt rekening met wanneer je geld bijstortte.
          </p>
        </Card>

        <Card className="p-6">
          <Heading
            title="Waarde door de tijd"
            description={
              from
                ? `Wat alles waard was, naast de startwaarde plus wat je sindsdien inlegde (${periodLabel}).`
                : "Wat alles waard was, naast wat je in totaal inlegde. Het verschil is je resultaat."
            }
          />
          <ValueChart points={series} investedLabel={from ? "Start + ingelegd" : "Ingelegd"} />
        </Card>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Tile label="Dividend en rente" value={formatEUR(income)}>
            {formatEUR(flows.dividends)} dividend (netto), {formatEUR(flows.interest)} rente
          </Tile>
          <Tile label="Kosten" value={formatEUR(costs)}>
            {formatEUR(flows.subscriptionFees)} abonnement, {formatEUR(flows.tradingFees)} transacties
          </Tile>
          <Tile label="Beurstaks (TOB)" value={formatEUR(flows.tax)}>
            op je aan- en verkopen
          </Tile>
          <Tile label={to ? "Toen niet verkocht" : "Nog niet verkocht"} value={signedEUR(unrealized)}>
            {formatEUR(now.holdingsValue)} waard, {formatEUR(now.state.openCost)} betaald
          </Tile>
        </div>

        {flows.deposited > 0 ? (
          <Card className="min-w-0 p-6">
            <Heading
              title="Stortingen"
              description={`${formatEUR(flows.deposited)} gestort ${periodLabel}, per ${
                depositColumns[0]?.key.includes("Q") ? "kwartaal" : "maand"
              }. Tik op een staaf voor het bedrag.`}
            />
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-5">
              <div className="min-w-0 lg:col-span-3">
                <StackedColumns
                  columns={depositColumns}
                  series={flows.bonus > 0 ? DEPOSIT_SERIES : DEPOSIT_SERIES.slice(0, 1)}
                  caption="Stortingen per periode"
                />
              </div>
              <dl className="grid min-w-0 grid-cols-2 content-start gap-x-6 gap-y-4 lg:col-span-2">
                <div>
                  <dt className="text-sm text-muted-foreground">Aantal stortingen</dt>
                  <dd className="text-lg font-semibold tabular-nums">{depositCount}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Gemiddeld per storting</dt>
                  <dd className="text-lg font-semibold tabular-nums">
                    {formatEUR(depositCount > 0 ? flows.deposited / depositCount : 0)}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">
                    {depositColumns[0]?.key.includes("Q") ? "Kwartalen" : "Maanden"} met een storting
                  </dt>
                  <dd className="text-lg font-semibold tabular-nums">
                    {depositPeriods.length} van {depositColumns.length}
                  </dd>
                </div>
                {biggestPeriod ? (
                  <div>
                    <dt className="text-sm text-muted-foreground">
                      Grootste {depositColumns[0]?.key.includes("Q") ? "kwartaal" : "maand"}
                    </dt>
                    <dd className="text-lg font-semibold tabular-nums">{formatEUR(biggestPeriod.values[0])}</dd>
                    <dd className="text-xs text-muted-foreground">{biggestPeriod.fullLabel}</dd>
                  </div>
                ) : null}
                {flows.bonus > 0 ? (
                  <div>
                    <dt className="text-sm text-muted-foreground">Bonus van BUX</dt>
                    <dd className="text-lg font-semibold tabular-nums">{formatEUR(flows.bonus)}</dd>
                  </div>
                ) : null}
                {flows.withdrawn > 0 ? (
                  <div>
                    <dt className="text-sm text-muted-foreground">Opgenomen</dt>
                    <dd className="text-lg font-semibold tabular-nums">{formatEUR(flows.withdrawn)}</dd>
                    <dd className="text-xs text-muted-foreground">niet in de grafiek</dd>
                  </div>
                ) : null}
              </dl>
            </div>
          </Card>
        ) : null}

        {income > 0 ? (
          <Card className="min-w-0 p-6">
            <Heading
              title="Dividend en rente"
              description={`${formatEUR(income)} netto ontvangen ${periodLabel}, per ${
                dividendColumns[0]?.key.includes("Q") ? "kwartaal" : "maand"
              }. Tik op een staaf om te zien van wie.`}
            />
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-5">
              <div className="min-w-0 lg:col-span-3">
                <StackedColumns
                  columns={dividendColumns}
                  series={INCOME_SERIES}
                  caption="Dividend en rente per periode"
                />
              </div>
              <div className="min-w-0 lg:col-span-2">
                <h3 className="mb-3 text-sm font-medium text-muted-foreground">Wie betaalde</h3>
                <BarList
                  rows={dividendBy.slice(0, 6)}
                  colors={dividendBy
                    .slice(0, 6)
                    .map((x) =>
                      x.label === "Rente op je cash" ? "var(--color-chart-5)" : "var(--color-chart-up)",
                    )}
                />
                {dividendBy.length > 6 ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    en {dividendBy.length - 6} andere samen{" "}
                    {formatEUR(dividendBy.slice(6).reduce((n, x) => n + x.total, 0))}
                  </p>
                ) : null}
              </div>
            </div>
          </Card>
        ) : null}

        {allCosts > 0 ? (
          <Card className="min-w-0 p-6">
            <Heading
              title="Kosten en taks"
              description={`${formatEUR(allCosts)} betaald ${periodLabel}, per ${
                costColumns[0]?.key.includes("Q") ? "kwartaal" : "maand"
              }. Tik op een staaf voor de verdeling.`}
            />
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-5">
              <div className="min-w-0 lg:col-span-3">
                <StackedColumns columns={costColumns} series={COST_SERIES} caption="Kosten en taks per periode" />
              </div>
              <div className="min-w-0 lg:col-span-2">
                <h3 className="mb-3 text-sm font-medium text-muted-foreground">Waaraan</h3>
                <BarList rows={costBy} colors={COST_SERIES.map((x) => x.color)} />
                {flows.deposited > 0 ? (
                  <p className="mt-4 text-xs text-muted-foreground">
                    Samen {percentPlain.format(allCosts / flows.deposited)} van de{" "}
                    {formatEUR(flows.deposited)} die je {periodLabel} stortte.
                  </p>
                ) : null}
              </div>
            </div>
          </Card>
        ) : null}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <Card className="min-w-0 p-6 lg:col-span-2">
            <Heading
              title="Verdeling"
              description={to ? `Naar waarde op ${formatDay(to)}.` : "Wat je nu hebt, naar wat het nu waard is."}
            />
            <div className="space-y-6">
              <CategoryPie rows={slices} />
              <BarList
                rows={slices}
                colors={slices.map((_, i) => pieColor(slices, i))}
                otherParts={rest.map((x) => ({ name: x.name, total: x.value, count: 1 }))}
              />
            </div>
          </Card>

          <Card className="min-w-0 p-6 lg:col-span-3">
            <Heading
              title={to ? `Wat je had op ${formatDay(to)}` : "Wat je nu hebt"}
              description={
                from
                  ? `Wat het kostte, wat het waard is en het resultaat ${periodLabel}. Tik op een regel voor de grafiek.`
                  : "Wat het kostte, wat het nu waard is en het verschil. Tik op een regel voor de grafiek."
              }
            />
            {/* Three columns, so it fits without scrolling sideways: the count,
                price and cost go in the small lines under the name and value. */}
            <table className="w-full table-fixed text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="pb-2 font-medium">Naam</th>
                  <th className="w-[6.75rem] pb-2 pl-2 text-right font-medium sm:w-32 sm:pl-3">Waarde</th>
                  <th className="w-[5.25rem] pb-2 pl-2 text-right font-medium sm:w-28 sm:pl-3">Resultaat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {holdings.map((x) => (
                  <HoldingRow
                    key={x.assetId}
                    label={x.name}
                    points={perAsset.get(x.assetId) ?? []}
                    investedLabel={from ? "Start + ingelegd" : "Ingelegd"}
                    name={
                      <>
                        <span className="line-clamp-2 block break-words font-medium" title={x.name}>
                          {x.name}
                        </span>
                        <span className="block break-words text-xs text-muted-foreground">
                          {quantity.format(x.quantity)} ×{" "}
                          {x.price
                            ? `${quantity.format(x.price.price)} ${x.price.currency}`
                            : "geen koers"}
                        </span>
                      </>
                    }
                    cells={
                      <>
                        <td className="py-2.5 pl-2 text-right align-top tabular-nums sm:pl-3">
                          <p className="font-medium">{formatEUR(x.value)}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {x.cost > 0 ? `betaald ${formatEUR(x.cost)}` : "gratis gekregen"}
                          </p>
                        </td>
                        <td
                          className={cn(
                            "py-2.5 pl-2 text-right align-top tabular-nums sm:pl-3",
                            tone(x.gain),
                          )}
                        >
                          <p>{signedEUR(x.gain)}</p>
                          {x.base > 0 ? (
                            <p className="text-xs">{percent.format(x.gain / x.base)}</p>
                          ) : null}
                        </td>
                      </>
                    }
                  />
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border font-semibold">
                  <td className="pt-2.5">Samen</td>
                  <td className="pt-2.5 pl-2 text-right align-top tabular-nums sm:pl-3">
                    <p>{formatEUR(now.holdingsValue)}</p>
                    <p className="truncate text-xs font-normal text-muted-foreground">
                      betaald {formatEUR(now.state.openCost)}
                    </p>
                  </td>
                  <td className={cn("pt-2.5 pl-2 text-right align-top tabular-nums sm:pl-3", tone(holdingsGain))}>
                    {signedEUR(holdingsGain)}
                  </td>
                </tr>
              </tfoot>
            </table>
            <p className="mt-4 text-xs text-muted-foreground">
              Koersen van Yahoo Finance, tot een kwartier vertraagd en omgerekend naar euro. Aandelen
              uit een splitsing of spin-off hebben geen kostprijs.
            </p>
          </Card>
        </div>

        <Card className="p-6">
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
              <span>
                <span className="block font-display text-lg font-bold">Koersbronnen</span>
                <span className="block text-sm text-muted-foreground">
                  Welke beursnotering bij welk aandeel hoort. Klopt er een niet, vul dan de
                  Yahoo-ticker in (bv. VWCE.DE); leeg laten is automatisch.
                </span>
              </span>
              <ChevronDown
                aria-hidden
                className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
              />
            </summary>
            <ul className="mt-5 divide-y divide-border">
              {holdings.map((x) => (
                <li key={x.assetId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="truncate text-sm font-medium">{x.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {x.assetId}
                      {x.price
                        ? ` · ${x.price.symbol} op ${x.price.exchange}, ${quantity.format(x.price.price)} ${x.price.currency}${x.price.manual ? " (zelf gekozen)" : ""}`
                        : " · geen koers gevonden"}
                    </p>
                  </div>
                  <SymbolForm
                    assetId={x.assetId}
                    symbol={x.price?.manual ? x.price.symbol : null}
                    label={x.name}
                  />
                </li>
              ))}
            </ul>
          </details>
        </Card>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="min-w-0 p-6">
            <Heading title="Per jaar" description="Wat er elk jaar in en uit ging." />
            {/* Whole euros, so six columns fit without scrolling sideways. */}
            <table className="w-full text-xs tabular-nums sm:text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="pb-2 font-medium">Jaar</th>
                  <th className="pb-2 pl-2 text-right font-medium">Gestort</th>
                  <th className="pb-2 pl-2 text-right font-medium">Gekocht</th>
                  <th className="pb-2 pl-2 text-right font-medium">Verkocht</th>
                  <th className="pb-2 pl-2 text-right font-medium">Dividend</th>
                  <th className="pb-2 pl-2 text-right font-medium">Kosten</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {years.map((y) => (
                  <tr key={y.year}>
                    <td className="py-2.5 font-medium">{y.year}</td>
                    <td className="py-2.5 pl-2 text-right">{wholeEUR.format(y.deposited)}</td>
                    <td className="py-2.5 pl-2 text-right">{wholeEUR.format(y.bought)}</td>
                    <td className="py-2.5 pl-2 text-right">{y.sold > 0 ? wholeEUR.format(y.sold) : "—"}</td>
                    <td className="py-2.5 pl-2 text-right">{wholeEUR.format(y.dividends + y.interest)}</td>
                    <td className="py-2.5 pl-2 text-right">{wholeEUR.format(y.costs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 text-xs text-muted-foreground">
              Dividend is inclusief rente op je cash, netto na bronheffing. Kosten zijn abonnement,
              transactiekosten en beurstaks.
            </p>
          </Card>

          <Card className="p-6">
            <Heading
              title="Verkocht"
              description={
                from
                  ? `Wat je ${periodLabel} helemaal verkocht, met het resultaat in die periode.`
                  : "Wat je verkocht en het resultaat volgens BUX, grootste eerst."
              }
            />
            {sold.length === 0 ? (
              <p className="text-sm text-muted-foreground">Niets verkocht in deze periode.</p>
            ) : (
              <>
                <ul className="divide-y divide-border">
                  {sold.slice(0, SOLD_SHOWN).map((x) => soldItem(x))}
                </ul>
                {sold.length > SOLD_SHOWN ? (
                  <details className="group">
                    <summary className="mt-3 flex cursor-pointer list-none items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                      <span className="group-open:hidden">Toon nog {sold.length - SOLD_SHOWN}</span>
                      <span className="hidden group-open:inline">Minder tonen</span>
                      <ChevronDown
                        aria-hidden
                        className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                      />
                    </summary>
                    <ul className="mt-3 divide-y divide-border border-t border-border pt-2.5">
                      {sold.slice(SOLD_SHOWN).map((x) => soldItem(x))}
                    </ul>
                  </details>
                ) : null}
              </>
            )}
          </Card>
        </div>

        <Card className="scroll-mt-24 p-6" id="transacties">
          {/* Closed by default; a filter or "Alle tonen" link opens it again. */}
          <details className="group" open={Boolean(params.soort) || showAll}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
            <span>
              <span className="block font-display text-lg font-bold">Transacties</span>
              <span className="block text-sm text-muted-foreground">
                {history.length} {history.length === 1 ? "beweging" : "bewegingen"}, nieuwste eerst.
              </span>
            </span>
            <ChevronDown
              aria-hidden
              className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
            />
          </summary>
          <nav aria-label="Soort transactie" className="mb-4 mt-5 flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <Link
                key={f.key}
                href={href(f.key)}
                scroll={false}
                aria-current={f.key === filter.key ? "page" : undefined}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm transition-colors",
                  f.key === filter.key
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card hover:bg-muted",
                )}
              >
                {f.label}
              </Link>
            ))}
          </nav>
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">Geen transacties van deze soort.</p>
          ) : (
            <ul className="divide-y divide-border">
              {shown.map((r, i) => {
                const shares = r.transfer === "ASSET_DEPOSIT";
                return (
                  <li key={`${r.time}-${i}`} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {label(r)}
                        {r.assetName ? (
                          <span className="font-normal text-muted-foreground"> · {r.assetName}</span>
                        ) : null}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDay(r.time.slice(0, 10))}
                        {r.quantity && (r.category === "trades" || shares)
                          ? ` · ${quantity.format(r.quantity)} stuks`
                          : ""}
                        {r.category === "trades" && r.price
                          ? ` à ${quantity.format(r.price)} ${r.assetCurrency ?? ""}`
                          : ""}
                        {shares && r.description ? ` · ${r.description}` : ""}
                      </p>
                    </div>
                    <p
                      className={cn(
                        "shrink-0 text-sm font-medium tabular-nums",
                        r.amount > 0 && !shares ? "text-[var(--color-positive)]" : undefined,
                      )}
                    >
                      {shares ? "—" : signedEUR(r.amount)}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          {!showAll && history.length > SHOWN ? (
            <Link
              href={href(filter.key, true)}
              scroll={false}
              className="mt-4 inline-block text-sm font-medium text-primary hover:underline"
            >
              Alle {history.length} tonen
            </Link>
          ) : null}
          </details>
        </Card>

        <Card className="p-6">
          <Heading
            title="Nieuwe export inlezen"
            description="Exporteer je transacties opnieuw in de BUX-app en kies het bestand. Wat er al stond, wordt overgeslagen."
          />
          <ImportForm compact />
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-xs text-muted-foreground">
              {rows.length} regels ingelezen, laatste van {formatDay(rows[rows.length - 1].time.slice(0, 10))}.
            </p>
            <ClearForm />
          </div>
        </Card>
      </div>
    </div>
  );
}

const MONTHS_SHORT = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const MONTHS_LONG = [
  "januari", "februari", "maart", "april", "mei", "juni",
  "juli", "augustus", "september", "oktober", "november", "december",
];

const INCOME_SERIES: StackSeries[] = [
  { label: "Dividend", color: "var(--color-chart-up)" },
  { label: "Rente", color: "var(--color-chart-5)" },
];

const DEPOSIT_SERIES: StackSeries[] = [
  { label: "Gestort", color: "var(--color-chart-1)" },
  { label: "Bonus", color: "var(--color-chart-5)" },
];

const COST_SERIES: StackSeries[] = [
  { label: "Abonnement", color: "var(--color-chart-1)" },
  { label: "Transactiekosten", color: "var(--color-chart-2)" },
  { label: "Beurstaks", color: "var(--color-chart-3)" },
];

const percentPlain = new Intl.NumberFormat("nl-BE", { style: "percent", maximumFractionDigits: 1 });

/**
 * Cash rows summed per month between two "YYYY-MM" months (inclusive), or per
 * quarter when that is more than two years. `pick` says which series a row
 * goes to (and, optionally, a name for the tooltip); empty buckets stay, so
 * gaps show.
 */
function buckets(
  rows: InvestmentRow[],
  fromMonth: string,
  toMonth: string,
  pick: (r: InvestmentRow, kind: RowKind) => { series: number; amount: number; name?: string } | null,
): StackColumn[] {
  const [fy, fm] = fromMonth.split("-").map(Number);
  const [ty, tm] = toMonth.split("-").map(Number);
  const months = (ty - fy) * 12 + (tm - fm) + 1;
  const quarters = months > 24;
  const keyOf = (y: number, m: number) =>
    quarters ? `${y}-Q${Math.floor((m - 1) / 3) + 1}` : `${y}-${String(m).padStart(2, "0")}`;

  const columns = new Map<string, StackColumn & { byName: Map<string, number> }>();
  let y = fy;
  let m = quarters ? Math.floor((fm - 1) / 3) * 3 + 1 : fm;
  let n = 0;
  while (y < ty || (y === ty && m <= tm)) {
    const key = keyOf(y, m);
    const q = Math.floor((m - 1) / 3) + 1;
    const label = quarters
      ? q === 1 || (n === 0 && q <= 2)
        ? String(y)
        : ""
      : months > 12
        ? m === 1 || (n === 0 && m <= 10)
          ? String(y)
          : m % 3 === 1
            ? MONTHS_SHORT[m - 1]
            : ""
        : MONTHS_SHORT[m - 1];
    columns.set(key, {
      key,
      label,
      fullLabel: quarters ? `${q}e kwartaal ${y}` : `${MONTHS_LONG[m - 1]} ${y}`,
      values: [],
      parts: [],
      byName: new Map(),
    });
    m += quarters ? 3 : 1;
    if (m > 12) {
      m -= 12;
      y += 1;
    }
    n += 1;
  }

  let seriesCount = 0;
  for (const r of rows) {
    if (!isCash(r)) continue;
    const hit = pick(r, kindOf(r));
    if (!hit) continue;
    seriesCount = Math.max(seriesCount, hit.series + 1);
    const c = columns.get(keyOf(Number(r.time.slice(0, 4)), Number(r.time.slice(5, 7))));
    if (!c) continue;
    c.values[hit.series] = (c.values[hit.series] ?? 0) + hit.amount;
    if (hit.name) c.byName.set(hit.name, (c.byName.get(hit.name) ?? 0) + hit.amount);
  }

  return [...columns.values()].map(({ byName, values, ...c }) => ({
    ...c,
    values: Array.from({ length: seriesCount }, (_, k) => values[k] ?? 0),
    parts: [...byName]
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount),
  }));
}
