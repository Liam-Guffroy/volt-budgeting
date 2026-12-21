import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { investmentRows } from "@/db/schema";
import { Card } from "@/components/ui/card";
import type { InvestmentRow } from "@/lib/bux";
import { formatDay, formatEUR } from "@/lib/format";
import { buildPortfolio, kindOf, listed, type RowKind } from "@/lib/portfolio";
import type { CategoryStat } from "@/lib/stats";
import { loadPrices } from "@/lib/quotes";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { AppHeader } from "../app-header";
import { BarList } from "../statistieken/bar-list";
import { CategoryPie, pieColor } from "../statistieken/category-pie";
import { Heading, Tile } from "../statistieken/parts";
import { ClearForm, ImportForm, SymbolForm } from "./forms";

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

const n = (s: string | null) => (s === null ? null : Number(s));

function label(r: InvestmentRow): string {
  if (r.type === "Subscription Fee") return "Abonnement";
  if (r.type === "Trading Fee") return "Transactiekost";
  if (r.transfer === "ASSET_DEPOSIT") return "Aandelen ontvangen";
  return KIND_LABELS[kindOf(r)];
}

/**
 * An overview of a BUX Zero account from its transaction export: what went in,
 * what it bought, what's still held (at cost — the export has no current
 * prices), dividends, costs and the result of what was sold.
 */
export default async function InvestingPage({
  searchParams,
}: {
  searchParams: Promise<{ soort?: string; alle?: string }>;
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

  const p = buildPortfolio(rows);
  const open = p.positions.filter((x) => x.open);
  const sold = p.positions
    .filter((x) => x.sold > 0)
    .sort((a, b) => Math.abs(b.realized) - Math.abs(a.realized));
  const prices = await loadPrices(
    userId,
    open.map((x) => ({
      assetId: x.assetId,
      name: x.name,
      currency: x.currency,
      lastPrice: x.lastPrice,
    })),
  );
  const holdings = open.map((x) => {
    const price = prices.get(x.assetId) ?? null;
    const value = price ? price.eur * x.quantity : null;
    return { ...x, price, value, gain: value === null ? null : value - x.cost };
  });
  const unpriced = holdings.filter((h) => h.value === null);
  // Without a price a holding counts at what it cost.
  const totalValue = holdings.reduce((t, h) => t + (h.value ?? h.cost), 0);
  const unrealized = totalValue - p.openCost;
  const priceTimes = [...prices.values()].map((q) => q.time).filter((t) => t > 0);
  const latestPrice = priceTimes.length > 0 ? Math.max(...priceTimes) : null;
  const netIn = p.deposited - p.withdrawn;
  const totalResult = totalValue + (p.cash ?? 0) - netIn;
  const costs = p.subscriptionFees + p.tradingFees;
  const income = p.dividends + p.interest;

  // The donut: the six largest holdings by cost, the rest folded together.
  const byValue = [...holdings]
    .map((h) => ({ ...h, worth: h.value ?? h.cost }))
    .sort((a, b) => b.worth - a.worth);
  const top = byValue.slice(0, 6);
  const rest = byValue.slice(6);
  const share = (v: number) => (totalValue > 0 ? v / totalValue : 0);
  const slices: CategoryStat[] = [
    ...top.map((x) => ({
      label: x.name,
      total: x.worth,
      count: 1,
      share: share(x.worth),
      other: false,
      previous: null,
    })),
    ...(rest.length > 0
      ? [
          {
            label: `Overige (${rest.length})`,
            total: rest.reduce((t, x) => t + x.worth, 0),
            count: rest.length,
            share: share(rest.reduce((t, x) => t + x.worth, 0)),
            other: true,
            previous: null,
          },
        ]
      : []),
  ];

  const filter = FILTERS.find((f) => f.key === params.soort) ?? FILTERS[0];
  const history = rows
    .filter(listed)
    .filter((r) => !filter.kinds || filter.kinds.includes(kindOf(r)))
    .reverse();
  const showAll = params.alle === "1";
  const shown = showAll ? history : history.slice(0, SHOWN);
  const href = (soort: string, alle?: boolean) => {
    const q = new URLSearchParams();
    if (soort !== "alles") q.set("soort", soort);
    if (alle) q.set("alle", "1");
    const s = q.toString();
    return `/beleggen${s ? `?${s}` : ""}#transacties`;
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <AppHeader active="beleggen" />

      <div className="space-y-6">
        <Card className="p-6">
          <p className="text-sm text-muted-foreground">Waarde van je beleggingen</p>
          <p className="mt-1 font-display text-5xl font-bold tracking-tight text-primary">
            {formatEUR(totalValue)}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            <span className={cn("font-medium", tone(unrealized))}>
              {signedEUR(unrealized)} ({percent.format(p.openCost > 0 ? unrealized / p.openCost : 0)})
            </span>{" "}
            op wat het kostte ({formatEUR(p.openCost)}).{" "}
            {latestPrice
              ? `Koersen van ${clock.format(new Date(latestPrice * 1000))}.`
              : "Er konden geen koersen opgehaald worden."}
            {unpriced.length > 0
              ? ` Zonder koers, aan aankoopwaarde: ${unpriced.map((h) => h.name).join(", ")}.`
              : ""}
          </p>
          <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-border pt-5 lg:grid-cols-4">
            <div>
              <dt className="text-sm text-muted-foreground">Netto ingelegd</dt>
              <dd className="mt-0.5 text-xl font-semibold tabular-nums">{formatEUR(netIn)}</dd>
              <dd className="text-xs text-muted-foreground">
                sinds {p.firstDate ? formatDay(p.firstDate) : "?"}
                {p.bonus > 0 ? `, plus ${formatEUR(p.bonus)} bonus` : ""}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Cash op je rekening</dt>
              <dd className="mt-0.5 text-xl font-semibold tabular-nums">
                {p.cash === null ? "—" : formatEUR(p.cash)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Totaal resultaat</dt>
              <dd className={cn("mt-0.5 text-xl font-semibold tabular-nums", tone(totalResult))}>
                {signedEUR(totalResult)}
              </dd>
              <dd className="text-xs text-muted-foreground">
                waarde + cash − ingelegd ({percent.format(netIn > 0 ? totalResult / netIn : 0)})
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Resultaat op verkopen</dt>
              <dd className={cn("mt-0.5 text-xl font-semibold tabular-nums", tone(p.realized))}>
                {signedEUR(p.realized)}
              </dd>
            </div>
          </dl>
        </Card>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Tile label="Dividend en rente" value={formatEUR(income)}>
            {formatEUR(p.dividends)} dividend (netto), {formatEUR(p.interest)} rente
          </Tile>
          <Tile label="Kosten" value={formatEUR(costs)}>
            {formatEUR(p.subscriptionFees)} abonnement, {formatEUR(p.tradingFees)} transacties
          </Tile>
          <Tile label="Beurstaks (TOB)" value={formatEUR(p.tax)}>
            op je aan- en verkopen
          </Tile>
          <Tile label="Aandelen en fondsen" value={String(open.length)}>
            nu in bezit, {p.positions.length - open.length} volledig verkocht
          </Tile>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <Card className="min-w-0 p-6 lg:col-span-2">
            <Heading title="Verdeling" description="Wat je nu hebt, naar wat het nu waard is." />
            <div className="space-y-6">
              <CategoryPie rows={slices} />
              <BarList rows={slices} colors={slices.map((_, i) => pieColor(slices, i))} />
            </div>
          </Card>

          <Card className="min-w-0 p-6 lg:col-span-3">
            <Heading
              title="Wat je nu hebt"
              description="Wat het kostte, wat het nu waard is en het verschil."
            />
            <div className="-mx-6 overflow-x-auto px-6">
              <table className="w-full min-w-[32rem] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="pb-2 font-medium">Naam</th>
                    <th className="pb-2 pl-4 text-right font-medium">Aantal</th>
                    <th className="pb-2 pl-4 text-right font-medium">Kostprijs</th>
                    <th className="pb-2 pl-4 text-right font-medium">Waarde</th>
                    <th className="pb-2 pl-4 text-right font-medium">Resultaat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {byValue.map((x) => (
                    <tr key={x.assetId}>
                      <td className="max-w-[14rem] py-2.5 pr-3">
                        <p className="truncate font-medium" title={x.name}>
                          {x.name}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {x.price
                            ? `koers ${quantity.format(x.price.price)} ${x.price.currency}`
                            : "geen koers"}
                          {x.cost > 0 ? ` · betaald ${formatEUR(x.cost / x.quantity)}/stuk` : ""}
                        </p>
                      </td>
                      <td className="py-2.5 pl-4 text-right tabular-nums">{quantity.format(x.quantity)}</td>
                      <td className="py-2.5 pl-4 text-right tabular-nums text-muted-foreground">
                        {formatEUR(x.cost)}
                      </td>
                      <td className="py-2.5 pl-4 text-right font-medium tabular-nums">
                        {x.value === null ? "—" : formatEUR(x.value)}
                      </td>
                      <td className={cn("py-2.5 pl-4 text-right tabular-nums", tone(x.gain ?? 0))}>
                        {x.gain === null ? (
                          "—"
                        ) : (
                          <>
                            <span className="block">{signedEUR(x.gain)}</span>
                            {x.cost > 0 ? (
                              <span className="block text-xs">{percent.format(x.gain / x.cost)}</span>
                            ) : null}
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border font-semibold">
                    <td className="pt-2.5">Samen</td>
                    <td />
                    <td className="pt-2.5 pl-4 text-right tabular-nums">{formatEUR(p.openCost)}</td>
                    <td className="pt-2.5 pl-4 text-right tabular-nums">{formatEUR(totalValue)}</td>
                    <td className={cn("pt-2.5 pl-4 text-right tabular-nums", tone(unrealized))}>
                      {signedEUR(unrealized)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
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
              {byValue.map((x) => (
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
            <div className="-mx-6 overflow-x-auto px-6">
              <table className="w-full min-w-[28rem] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="pb-2 font-medium">Jaar</th>
                    <th className="pb-2 text-right font-medium">Gestort</th>
                    <th className="pb-2 text-right font-medium">Gekocht</th>
                    <th className="pb-2 text-right font-medium">Verkocht</th>
                    <th className="pb-2 text-right font-medium">Dividend</th>
                    <th className="pb-2 text-right font-medium">Kosten</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {p.years.map((y) => (
                    <tr key={y.year}>
                      <td className="py-2.5 font-medium">{y.year}</td>
                      <td className="py-2.5 text-right">{formatEUR(y.deposited)}</td>
                      <td className="py-2.5 text-right">{formatEUR(y.bought)}</td>
                      <td className="py-2.5 text-right">{y.sold > 0 ? formatEUR(y.sold) : "—"}</td>
                      <td className="py-2.5 text-right">{formatEUR(y.dividends + y.interest)}</td>
                      <td className="py-2.5 text-right">{formatEUR(y.costs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              Dividend is inclusief rente op je cash, netto na bronheffing. Kosten zijn abonnement,
              transactiekosten en beurstaks.
            </p>
          </Card>

          <Card className="p-6">
            <Heading
              title="Verkocht"
              description="Wat je verkocht en het resultaat volgens BUX, grootste eerst."
            />
            {sold.length === 0 ? (
              <p className="text-sm text-muted-foreground">Je hebt nog niets verkocht.</p>
            ) : (
              <ul className="divide-y divide-border">
                {sold.map((x) => (
                  <li key={x.assetId} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{x.name}</p>
                      <p className="text-xs text-muted-foreground">
                        verkocht voor {formatEUR(x.sold)}
                        {x.open ? ", deels nog in bezit" : ""}
                      </p>
                    </div>
                    <p className={cn("text-sm font-medium tabular-nums", tone(x.realized))}>
                      {signedEUR(x.realized)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card className="scroll-mt-24 p-6" id="transacties">
          <Heading
            title="Transacties"
            description={`${history.length} ${history.length === 1 ? "beweging" : "bewegingen"}, nieuwste eerst.`}
          />
          <nav aria-label="Soort transactie" className="mb-4 flex flex-wrap gap-2">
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
        </Card>

        <Card className="p-6">
          <Heading
            title="Nieuwe export inlezen"
            description="Exporteer je transacties opnieuw in de BUX-app en kies het bestand. Wat er al stond, wordt overgeslagen."
          />
          <ImportForm compact />
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-xs text-muted-foreground">
              {p.rowCount} regels ingelezen, laatste van {p.lastDate ? formatDay(p.lastDate) : "?"}.
            </p>
            <ClearForm />
          </div>
        </Card>
      </div>
    </div>
  );
}
