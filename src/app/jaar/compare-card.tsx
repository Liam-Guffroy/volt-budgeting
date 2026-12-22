import { formatEUR } from "@/lib/format";
import type { CostChange } from "@/lib/compare";
import { cn } from "@/lib/utils";
import type { YearTotals } from "@/lib/year";
import { FoldCard } from "../fold-card";
import { ShowMore } from "../show-more";

const signed = (v: number) => (v > 0 ? "+" : "") + formatEUR(v);
/** Green when a change is good news: less spent, or more left. */
const tone = (v: number, moreIsGood: boolean) =>
  Math.abs(v) < 0.005
    ? "text-muted-foreground"
    : v > 0 === moreIsGood
      ? "text-[var(--color-positive)]"
      : "text-[var(--color-negative)]";

const ROWS: { label: string; pick: (t: YearTotals) => number; moreIsGood: boolean }[] = [
  { label: "Inkomen", pick: (t) => t.income, moreIsGood: true },
  { label: "Vaste kosten", pick: (t) => t.regular, moreIsGood: false },
  { label: "Reserveren", pick: (t) => t.reserve, moreIsGood: false },
  { label: "Eenmalig", pick: (t) => t.oneTime, moreIsGood: false },
  { label: "Over", pick: (t) => t.remaining, moreIsGood: true },
];

/** This year next to the last one, over the same finished months. */
export function CompareCard({
  year,
  span,
  now,
  before,
  categories,
}: {
  year: number;
  /** "januari tot en met november". */
  span: string;
  now: YearTotals;
  before: YearTotals;
  categories: { name: string; before: number; after: number; difference: number }[];
}) {
  return (
    <FoldCard
      id="jaar-vergelijking"
      title={`Naast ${year - 1}`}
      description={`Dezelfde afgesloten maanden in beide jaren (${span}).`}
      summary={signed(now.remaining - before.remaining)}
    >
      <div className="grid gap-8 lg:grid-cols-2">
        <table className="w-full self-start text-sm tabular-nums">
          <thead>
            <tr className="border-b border-border text-right text-xs text-muted-foreground">
              <th className="pb-2 text-left font-medium">
                <span className="sr-only">Wat</span>
              </th>
              <th className="pb-2 pl-2 font-medium">{year - 1}</th>
              <th className="pb-2 pl-2 font-medium">{year}</th>
              <th className="pb-2 pl-2 font-medium">Verschil</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {ROWS.map(({ label, pick, moreIsGood }) => {
              const difference = pick(now) - pick(before);
              return (
                <tr key={label} className="text-right last:font-semibold">
                  <th scope="row" className="py-2.5 text-left font-medium">
                    {label}
                  </th>
                  <td className="whitespace-nowrap py-2.5 pl-2 max-sm:text-xs">{formatEUR(pick(before))}</td>
                  <td className="whitespace-nowrap py-2.5 pl-2 max-sm:text-xs">{formatEUR(pick(now))}</td>
                  <td className={cn("whitespace-nowrap py-2.5 pl-2 max-sm:text-xs", tone(difference, moreIsGood))}>
                    {signed(difference)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {categories.length > 0 ? (
          <div>
            <h3 className="mb-1 text-sm font-medium text-muted-foreground">Grootste verschillen per categorie</h3>
            <ul className="divide-y divide-border">
              {categories.slice(0, 5).map((c) => (
                <li key={c.name} className="flex items-baseline justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{c.name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      van {formatEUR(c.before)} naar {formatEUR(c.after)}
                    </p>
                  </div>
                  <p className={cn("shrink-0 text-sm font-medium tabular-nums", tone(c.difference, false))}>
                    {signed(c.difference)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </FoldCard>
  );
}

/** Which fixed costs came, went or changed price during the year. */
export function CostChangesCard({
  changes,
  from,
  to,
}: {
  changes: CostChange[];
  /** The two months compared, "januari" and "december". */
  from: string;
  to: string;
}) {
  if (changes.length === 0) return null;
  const total = changes.reduce((t, c) => t + c.difference, 0);
  const row = (c: CostChange) => (
    <li key={c.name} className="flex items-baseline justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{c.name}</p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {c.before === null
            ? `nieuw, ${formatEUR(c.after ?? 0)}`
            : c.after === null
              ? `gestopt, was ${formatEUR(c.before)}`
              : `van ${formatEUR(c.before)} naar ${formatEUR(c.after)}`}
        </p>
      </div>
      <p className={cn("shrink-0 text-sm font-medium tabular-nums", tone(c.difference, false))}>
        {signed(c.difference)}
      </p>
    </li>
  );
  return (
    <FoldCard
      id="jaar-prijzen"
      title="Wat werd duurder of goedkoper"
      description={`Je vaste kosten per maand, ${from} naast ${to}. Samen ${signed(total)} per maand, of ${signed(total * 12)} per jaar.`}
      summary={`${signed(total)} / mnd`}
    >
      <ul className="divide-y divide-border">{changes.slice(0, 6).map(row)}</ul>
      <ShowMore count={changes.length - 6}>
        <ul className="divide-y divide-border border-t border-border">{changes.slice(6).map(row)}</ul>
      </ShowMore>
    </FoldCard>
  );
}
