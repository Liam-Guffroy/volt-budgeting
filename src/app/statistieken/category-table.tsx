import Link from "next/link";
import { formatEUR } from "@/lib/format";
import { daysIn, type MonthKey } from "@/lib/month";
import type { CategoryMonths } from "@/lib/stats";
import { cn } from "@/lib/utils";

const whole = new Intl.NumberFormat("nl-BE", { maximumFractionDigits: 0 });

/**
 * Categories against months. Every amount is written out; the bar under it is
 * scaled to the category's own highest month, so a rise shows in small
 * categories too. Phones get the last three months.
 */
export function CategoryTable({
  rows,
  months,
  running,
}: {
  rows: CategoryMonths[];
  months: { month: MonthKey; label: string; fullLabel: string }[];
  running: boolean;
}) {
  const early = (i: number) => i < months.length - 3 && "hidden sm:table-cell";
  return (
    <table className="w-full table-fixed text-sm tabular-nums">
      <caption className="sr-only">Eenmalige kosten per categorie en per maand, in euro</caption>
      <thead>
        <tr className="border-b border-border text-xs text-muted-foreground">
          <th scope="col" className="w-[34%] pb-2 text-left font-medium sm:w-[22%]">
            Categorie
          </th>
          {months.map((m, i) => (
            <th key={m.fullLabel} scope="col" className={cn("pb-2 pl-3 text-right font-medium", early(i))}>
              <span className="sr-only">{m.fullLabel}</span>
              <span aria-hidden>{m.label}</span>
            </th>
          ))}
          <th scope="col" className="pb-2 pl-3 text-right font-medium">
            <span className="sm:hidden">Gem.</span>
            <span className="hidden sm:inline">Gemiddeld</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map((r) => {
          const top = Math.max(...r.totals);
          return (
            <tr key={r.label}>
              <th scope="row" className="truncate py-2.5 text-left font-medium">
                {r.label}
              </th>
              {r.totals.map((t, i) => (
                <td
                  key={i}
                  title={`${r.label}, ${months[i].fullLabel}: ${formatEUR(t)}`}
                  className={cn("py-2.5 pl-3 text-right", t === 0 && "text-muted-foreground", early(i))}
                >
                  {t === 0 ? (
                    "0"
                  ) : (
                    <Link
                      href={`/zoeken?${new URLSearchParams({
                        q: r.label,
                        soort: "kosten",
                        van: `${months[i].month}-01`,
                        tot: `${months[i].month}-${daysIn(months[i].month)}`,
                      })}`}
                      prefetch={false}
                      className="hit-lg rounded underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {whole.format(t)}
                    </Link>
                  )}
                  <span aria-hidden className="mt-1 flex h-1 justify-end">
                    {t > 0 ? (
                      <span
                        className={cn("rounded-full bg-chart-1", running && i === r.totals.length - 1 && "opacity-50")}
                        style={{ width: `${Math.max((t / top) * 100, 4)}%` }}
                      />
                    ) : null}
                  </span>
                </td>
              ))}
              <td className="py-2.5 pl-3 text-right align-top font-medium">{whole.format(r.average)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
