import { formatEUR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FoldCard } from "../fold-card";

export interface AccountChange {
  name: string;
  /** What it was worth at the start of each period; null when it didn't count yet. */
  before: (number | null)[];
  now: number;
}

const tone = (v: number) =>
  v > 0.005 ? "text-[var(--color-positive)]" : v < -0.005 ? "text-[var(--color-negative)]" : "text-muted-foreground";
/** Phones have room for the first and the last period. */
const middle = (i: number) => i === 1 && "hidden sm:table-cell";
const signed = (v: number) => (v > 0.005 ? "+" : "") + formatEUR(v);

/** Which account made the difference, over a month, three months and a year. */
export function ChangesCard({ rows, periods }: { rows: AccountChange[]; periods: string[] }) {
  // A period only adds up when every account was there at its start.
  const totals = periods.map((_, i) =>
    rows.every((r) => r.before[i] !== null) ? rows.reduce((t, r) => t + r.now - r.before[i]!, 0) : null,
  );
  const cell = (v: number | null, key: number, strong = false) => (
    <td
      key={key}
      className={cn(
        "whitespace-nowrap py-2.5 pl-3 text-right",
        middle(key),
        v === null ? "text-muted-foreground" : tone(v),
        strong && "font-semibold",
      )}
    >
      {v === null ? (
        <>
          <span aria-hidden>—</span>
          <span className="sr-only">nog niet te vergelijken</span>
        </>
      ) : (
        signed(v)
      )}
    </td>
  );
  return (
    <FoldCard
      id="vermogen-verschil"
      title="Wat maakte het verschil"
      description="Hoeveel elke rekening groeide of kromp, stortingen inbegrepen. Een streepje: die telde toen nog niet mee."
    >
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground">
            <th scope="col" className="pb-2 text-left font-medium">
              Rekening
            </th>
            {periods.map((p, i) => (
              <th key={p} scope="col" className={cn("pb-2 pl-3 text-right font-medium", middle(i))}>
                {p}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <tr key={r.name}>
              <th scope="row" className="py-2.5 text-left font-medium">
                {r.name}
              </th>
              {r.before.map((b, i) => cell(b === null ? null : r.now - b, i))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-border">
            <th scope="row" className="py-2.5 text-left font-semibold">
              Samen
            </th>
            {totals.map((t, i) => cell(t, i, true))}
          </tr>
        </tfoot>
      </table>
    </FoldCard>
  );
}
