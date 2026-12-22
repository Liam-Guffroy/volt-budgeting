import { ChevronDown } from "lucide-react";
import type { CategoryPart } from "@/lib/categories";
import { quickAddKey } from "@/lib/quick-adds";
import type { CategoryStat } from "@/lib/stats";
import { formatEUR } from "@/lib/format";
import { DrawIn } from "../motion/draw-in";
import { cn } from "@/lib/utils";

const percent = new Intl.NumberFormat("nl-BE", {
  style: "percent",
  maximumFractionDigits: 0,
});

/** "15%" — but "<1%" for a real yet tiny share, which would otherwise read "0%". */
function formatShare(share: number): string {
  return share > 0 && share < 0.005 ? "<1%" : percent.format(share);
}

/**
 * Ranked horizontal bars: label and amount, a thin bar, then the details. One
 * series, so every bar is the same colour (not a ramp — the categories have no
 * order); the folded "Overige" row is the de-emphasis grey. Every label and
 * value is plain text, so the list is its own table view.
 *
 * A category made of several names ("Boodschappen": Lidl, Colruyt, …) can be
 * opened to show what it is made of, when `parts` has it.
 */
export function BarList({
  rows,
  suffix,
  showCount,
  previousName,
  parts,
  colors,
  otherParts,
}: {
  rows: CategoryStat[];
  /** Appended to each amount, e.g. " / mnd". */
  suffix?: string;
  /** Show "3×" — meaningful for one-off entries, not for recurring costs. */
  showCount?: boolean;
  /** Month name for the comparison line, e.g. "oktober"; omit to hide it. */
  previousName?: string;
  /** Per category key, the names inside it (lib/categories categoryParts). */
  parts?: ReadonlyMap<string, CategoryPart[]>;
  /** Per row, a fill colour: the list then doubles as a pie chart's legend. */
  colors?: string[];
  /** What the folded "Overige" row is made of, so it can be opened too. */
  otherParts?: CategoryPart[];
}) {
  const max = Math.max(...rows.map((r) => r.total), 0);

  return (
    <DrawIn>
    <ul className="space-y-4">
      {rows.map((r, i) => {
        const color = colors?.[i];
        const inside = r.other ? otherParts : parts?.get(quickAddKey(r.label));
        const row = (
          <>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-1 font-medium">
                {color ? (
                  <span aria-hidden className="mr-1 size-2.5 shrink-0 rounded-full" style={{ background: color }} />
                ) : null}
                <span className="truncate">{r.label}</span>
                {inside ? (
                  <ChevronDown
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
                  />
                ) : null}
              </span>
                <span className="shrink-0 font-medium tabular-nums">
                  {formatEUR(r.total)}
                  {suffix ? (
                    <span className="font-normal text-muted-foreground">{suffix}</span>
                  ) : null}
                </span>
              </div>

              <div className="mt-1.5 h-2">
                <div
                  className={cn(
                    "grow-x h-full min-w-1 rounded-full",
                    r.other ? "bg-muted-foreground/50" : "bg-chart-up",
                  )}
                  style={{
                    "--i": i,
                    width: max > 0 ? `${(r.total / max) * 100}%` : "0%",
                    ...(color ? { background: color } : {}),
                  } as React.CSSProperties}
                />
              </div>

              <div className="mt-1.5 flex justify-between gap-3 text-xs text-muted-foreground">
                <span>
                  {showCount ? `${r.count}×, ` : ""}
                  {formatShare(r.share)}
                </span>
                {previousName && r.previous !== null ? (
                  <span className="tabular-nums">
                    {r.previous > 0 ? `${previousName}: ${formatEUR(r.previous)}` : `niet in ${previousName}`}
                  </span>
                ) : null}
              </div>
          </>
        );
        if (!inside) return <li key={r.label}>{row}</li>;
        // A native disclosure: works without script and with the keyboard.
        return (
          <li key={r.label}>
            <details className="group">
              <summary className="-mx-2 cursor-pointer list-none rounded-xl px-2 py-1 transition-colors hover:bg-muted [&::-webkit-details-marker]:hidden">
                {row}
              </summary>
              <ul className="mt-2 ml-1 space-y-2 border-l-2 border-border pl-3">
                {inside.map((p) => (
                  <li key={p.name} className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">
                      {p.name}
                      <span className="ml-1.5 text-xs text-muted-foreground">
                        {showCount ? `${p.count}×, ` : ""}
                        {formatShare(r.total > 0 ? p.total / r.total : 0)}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {formatEUR(p.total)}
                      {suffix ? <span className="text-muted-foreground">{suffix}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        );
      })}
    </ul>
    </DrawIn>
  );
}
