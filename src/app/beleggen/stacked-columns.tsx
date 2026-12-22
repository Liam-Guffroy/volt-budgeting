import { axisEUR, formatEUR } from "@/lib/format";
import { niceScale } from "@/lib/stats";
import { cn } from "@/lib/utils";

export interface StackSeries {
  label: string;
  /** A CSS colour, e.g. "var(--color-chart-up)". */
  color: string;
}

export interface StackColumn {
  /** "2026-03" or "2026-Q1" */
  key: string;
  /** Axis label; empty to leave the column unlabelled. */
  label: string;
  /** "maart 2026" or "1e kwartaal 2026" */
  fullLabel: string;
  /** One amount per series, in the same order. */
  values: number[];
  /** Optional detail for the tooltip, largest first (e.g. who paid). */
  parts: { name: string; amount: number }[];
}

/**
 * Amounts per month or quarter as stacked columns: the first series at the
 * bottom, a 2px gap between segments, a 4px rounded top. Each slot is a
 * button (tap or focus on phones) with a tooltip; a table view sits under it.
 */
export function StackedColumns({
  columns,
  series,
  caption,
  partsLabel = "Van",
}: {
  columns: StackColumn[];
  series: StackSeries[];
  /** For screen readers, e.g. "Dividend en rente per periode". */
  caption: string;
  /** Table header for the parts column. */
  partsLabel?: string;
}) {
  const total = (c: StackColumn) => c.values.reduce((n, v) => n + Math.max(0, v), 0);
  const { hi, ticks } = niceScale(columns.map(total), 3);
  const axisLabel = axisEUR(ticks);
  const pct = (v: number) => (hi > 0 ? (v / hi) * 100 : 0);
  const last = columns.length - 1;
  const filled = columns.filter((c) => total(c) > 0);
  // The legend only names what is in the chart.
  const used = series.filter((_, k) => columns.some((c) => (c.values[k] ?? 0) > 0));
  const hasParts = filled.some((c) => c.parts.length > 0);

  return (
    <div>
      {series.length > 1 && used.length > 0 ? (
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {used.map((s) => (
            <span key={s.label} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-sm" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      ) : null}

      <div className="flex">
        <div className="relative h-44 w-12 shrink-0" aria-hidden>
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute right-2 translate-y-1/2 text-xs tabular-nums text-muted-foreground"
              style={{ bottom: `${pct(t)}%` }}
            >
              {axisLabel(t)}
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
            {columns.map((c, i) => {
              const sum = total(c);
              const shown = c.values
                .map((v, k) => ({ v, k }))
                .filter((x) => x.v > 0);
              return (
                <button
                  key={c.key}
                  type="button"
                  aria-label={`${c.fullLabel}: ${formatEUR(sum)}${
                    series.length > 1 && shown.length > 0
                      ? ` (${shown.map((x) => `${series[x.k].label.toLowerCase()} ${formatEUR(x.v)}`).join(", ")})`
                      : ""
                  }`}
                  className="group relative min-w-0 flex-1 rounded-md outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {sum > 0 ? (
                    <span
                      aria-hidden
                      className="grow-y absolute bottom-0 left-1/2 flex w-[min(24px,70%)] -translate-x-1/2 flex-col-reverse gap-[2px]"
                      style={{ height: `max(2px, ${pct(sum)}%)` }}
                    >
                      {shown.map((x, j) => (
                        <span
                          key={x.k}
                          className={cn("min-h-[2px]", j === shown.length - 1 && "rounded-t-[4px]")}
                          style={{ flexGrow: x.v, flexBasis: 0, background: series[x.k].color }}
                        />
                      ))}
                    </span>
                  ) : null}
                  <span
                    aria-hidden
                    className={cn(
                      "pointer-events-none absolute z-10 mb-2 hidden min-w-40 whitespace-nowrap rounded-lg border border-border bg-card px-3 py-2 text-left shadow-md group-hover:block group-focus:block",
                      i < 2 ? "left-0" : i > last - 2 ? "right-0" : "left-1/2 -translate-x-1/2",
                    )}
                    style={{ bottom: `${pct(sum)}%` }}
                  >
                    <span className="block text-xs text-muted-foreground">{c.fullLabel}</span>
                    <span className="block text-sm font-semibold tabular-nums">{formatEUR(sum)}</span>
                    {series.length > 1
                      ? shown
                          .slice()
                          .reverse()
                          .map((x) => (
                            <span
                              key={x.k}
                              className="flex items-center justify-between gap-4 text-xs tabular-nums"
                            >
                              <span className="flex items-center gap-1.5">
                                <span className="size-2 rounded-sm" style={{ background: series[x.k].color }} />
                                {series[x.k].label}
                              </span>
                              <span>{formatEUR(x.v)}</span>
                            </span>
                          ))
                      : null}
                    {c.parts.length > 0 ? (
                      <span className="mt-1 block border-t border-border pt-1">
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
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="ml-12 mt-2 flex gap-[2px]" aria-hidden>
        {columns.map((c) => (
          <span key={c.key} className="min-w-0 flex-1 whitespace-nowrap text-center text-xs text-muted-foreground">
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

      {filled.length > 0 ? (
        <details className="mt-4 text-sm">
          <summary className="-mx-2 w-fit cursor-pointer rounded-lg px-2 text-muted-foreground hover:text-foreground pointer-coarse:py-3">Bekijk als tabel</summary>
          <div className="-mx-1 overflow-x-auto px-1">
            <table className="mt-2 w-full tabular-nums">
              <caption className="sr-only">{caption}</caption>
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="pb-2 font-medium">Periode</th>
                  {hasParts ? <th className="pb-2 font-medium">{partsLabel}</th> : null}
                  {series.map((s) => (
                    <th key={s.label} className="pb-2 pl-3 text-right font-medium">
                      {s.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filled
                  .slice()
                  .reverse()
                  .map((c) => (
                    <tr key={c.key}>
                      <td className="py-2 align-top">{c.fullLabel}</td>
                      {hasParts ? (
                        <td className="py-2 align-top text-muted-foreground">
                          {c.parts.map((p) => p.name).join(", ")}
                        </td>
                      ) : null}
                      {series.map((_, k) => (
                        <td key={k} className="py-2 pl-3 text-right align-top">
                          {(c.values[k] ?? 0) > 0 ? formatEUR(c.values[k]) : "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </div>
  );
}
