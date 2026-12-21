import { formatEUR } from "@/lib/format";
import { niceScale } from "@/lib/stats";
import { cn } from "@/lib/utils";

export interface DividendColumn {
  /** "2026-03" or "2026-Q1" */
  key: string;
  /** Axis label; empty to leave the column unlabelled. */
  label: string;
  /** "maart 2026" or "1e kwartaal 2026" */
  fullLabel: string;
  /** Dividend plus interest. */
  total: number;
  dividend: number;
  interest: number;
  /** Who paid dividend, largest first. */
  parts: { name: string; amount: number }[];
}

const tick = new Intl.NumberFormat("nl-BE", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

/**
 * Dividend and interest received per month or quarter, stacked: dividend
 * (teal) at the bottom, interest (amber) on top with a 2px gap. Each slot is a
 * button (tap or focus on phones) with a tooltip naming who paid; a table view
 * sits underneath (the amber is light on white, so the numbers stay readable).
 */
export function DividendColumns({ columns }: { columns: DividendColumn[] }) {
  const { hi, ticks } = niceScale(columns.map((c) => c.total), 3);
  const pct = (v: number) => (hi > 0 ? (v / hi) * 100 : 0);
  const last = columns.length - 1;
  const paid = columns.filter((c) => c.total > 0);

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-sm bg-chart-up" /> Dividend
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-sm bg-chart-5" /> Rente
        </span>
      </div>
      <div className="flex">
        <div className="relative h-44 w-12 shrink-0" aria-hidden>
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute right-2 translate-y-1/2 text-xs tabular-nums text-muted-foreground"
              style={{ bottom: `${pct(t)}%` }}
            >
              {tick.format(t)}
            </span>
          ))}
        </div>

        <div className="relative h-44 flex-1">
          {ticks.map((t) => (
            <div
              key={t}
              aria-hidden
              className={cn(
                "absolute inset-x-0 border-t",
                t === 0 ? "border-muted-foreground/50" : "border-border",
              )}
              style={{ bottom: `${pct(t)}%` }}
            />
          ))}

          <div className="absolute inset-0 flex gap-[2px]">
            {columns.map((c, i) => (
              <button
                key={c.key}
                type="button"
                aria-label={`${c.fullLabel}: ${formatEUR(c.total)}`}
                className="group relative min-w-0 flex-1 rounded-md outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
              >
                {c.total > 0 ? (
                  <span
                    aria-hidden
                    className="absolute bottom-0 left-1/2 flex w-[min(24px,70%)] -translate-x-1/2 flex-col-reverse gap-[2px]"
                    style={{ height: `max(2px, ${pct(c.total)}%)` }}
                  >
                    {c.dividend > 0 ? (
                      <span
                        className={cn("min-h-[2px] bg-chart-up", c.interest > 0 ? "" : "rounded-t-[4px]")}
                        style={{ flexGrow: c.dividend, flexBasis: 0 }}
                      />
                    ) : null}
                    {c.interest > 0 ? (
                      <span
                        className="min-h-[2px] rounded-t-[4px] bg-chart-5"
                        style={{ flexGrow: c.interest, flexBasis: 0 }}
                      />
                    ) : null}
                  </span>
                ) : null}
                <span
                  aria-hidden
                  className={cn(
                    "pointer-events-none absolute z-10 mb-2 hidden min-w-40 whitespace-nowrap rounded-lg border border-border bg-card px-3 py-2 text-left shadow-md group-hover:block group-focus:block",
                    i < 2 ? "left-0" : i > last - 2 ? "right-0" : "left-1/2 -translate-x-1/2",
                  )}
                  style={{ bottom: `${pct(c.total)}%` }}
                >
                  <span className="block text-xs text-muted-foreground">{c.fullLabel}</span>
                  <span className="block text-sm font-semibold tabular-nums">{formatEUR(c.total)}</span>
                  {c.interest > 0 ? (
                    <span className="mb-1 flex items-center justify-between gap-4 text-xs tabular-nums">
                      <span className="flex items-center gap-1.5">
                        <span className="size-2 rounded-sm bg-chart-5" /> Rente
                      </span>
                      <span>{formatEUR(c.interest)}</span>
                    </span>
                  ) : null}
                  {c.dividend > 0 && c.interest > 0 ? (
                    <span className="flex items-center justify-between gap-4 text-xs tabular-nums">
                      <span className="flex items-center gap-1.5">
                        <span className="size-2 rounded-sm bg-chart-up" /> Dividend
                      </span>
                      <span>{formatEUR(c.dividend)}</span>
                    </span>
                  ) : null}
                  {c.parts.slice(0, 5).map((p) => (
                    <span key={p.name} className="flex justify-between gap-4 text-xs tabular-nums">
                      <span className="max-w-48 truncate">{p.name}</span>
                      <span>{formatEUR(p.amount)}</span>
                    </span>
                  ))}
                  {c.parts.length > 5 ? (
                    <span className="block text-xs text-muted-foreground">
                      en {c.parts.length - 5} andere
                    </span>
                  ) : null}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="ml-12 mt-2 flex gap-[2px]" aria-hidden>
        {columns.map((c) => (
          <span key={c.key} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-xs text-muted-foreground">
            {/^\d/.test(c.label) ? (
              c.label
            ) : (
              <>
                {/* Month names run together on a phone: first letter there. */}
                <span className="sm:hidden">{c.label.slice(0, 1)}</span>
                <span className="hidden sm:inline">{c.label}</span>
              </>
            )}
          </span>
        ))}
      </div>

      {paid.length > 0 ? (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-muted-foreground">Bekijk als tabel</summary>
          <table className="mt-2 w-full tabular-nums">
            <caption className="sr-only">Dividend en rente per periode</caption>
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="pb-2 font-medium">Periode</th>
                <th className="pb-2 font-medium">Van</th>
                <th className="pb-2 text-right font-medium">Dividend</th>
                <th className="pb-2 pl-3 text-right font-medium">Rente</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {paid
                .slice()
                .reverse()
                .map((c) => (
                  <tr key={c.key}>
                    <td className="py-2 align-top">{c.fullLabel}</td>
                    <td className="py-2 align-top text-muted-foreground">
                      {c.parts.map((p) => p.name).join(", ")}
                    </td>
                    <td className="py-2 text-right align-top">{c.dividend > 0 ? formatEUR(c.dividend) : "—"}</td>
                    <td className="py-2 pl-3 text-right align-top">{c.interest > 0 ? formatEUR(c.interest) : "—"}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </details>
      ) : null}
    </div>
  );
}
