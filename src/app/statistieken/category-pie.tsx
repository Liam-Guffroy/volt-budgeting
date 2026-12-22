import type { CategoryStat } from "@/lib/stats";
import { formatEUR } from "@/lib/format";
import { DrawIn } from "../motion/draw-in";

/**
 * Slice colours in fixed order: the biggest category gets the first. Six
 * categorical steps (validated as an adjacent set in both themes) plus the
 * de-emphasis grey for "Overige". The BarList beside the pie uses the same
 * list, so the list is the legend and the table view.
 */
export const PIE_COLORS = [
  "var(--color-chart-1)",
  "var(--color-chart-2)",
  "var(--color-chart-3)",
  "var(--color-chart-4)",
  "var(--color-chart-5)",
  "var(--color-chart-6)",
];
export const OTHER_COLOR = "color-mix(in oklab, var(--color-muted-foreground) 50%, transparent)";

export const pieColor = (rows: CategoryStat[], i: number) =>
  rows[i].other ? OTHER_COLOR : (PIE_COLORS[i] ?? OTHER_COLOR);

const percent = new Intl.NumberFormat("nl-BE", { style: "percent", maximumFractionDigits: 0 });

const SIZE = 180;
const R = SIZE / 2;
const INNER = R * 0.62;

function point(r: number, angle: number) {
  return `${R + r * Math.sin(angle)} ${R - r * Math.cos(angle)}`;
}

/** A donut slice from angle a to b (radians, clockwise from the top). */
function slice(a: number, b: number) {
  const large = b - a > Math.PI ? 1 : 0;
  return [
    `M ${point(R, a)}`,
    `A ${R} ${R} 0 ${large} 1 ${point(R, b)}`,
    `L ${point(INNER, b)}`,
    `A ${INNER} ${INNER} 0 ${large} 0 ${point(INNER, a)}`,
    "Z",
  ].join(" ");
}

/**
 * The share of each category as a donut, the total in the middle. Hover a
 * slice for its name and amount; the list next to it carries the same numbers.
 */
export function CategoryPie({ rows }: { rows: CategoryStat[] }) {
  const visible = rows.map((r, i) => ({ r, color: pieColor(rows, i) })).filter((s) => s.r.total > 0);
  const total = visible.reduce((t, s) => t + s.r.total, 0);
  if (total <= 0) return null;

  let at = 0;
  const slices = visible.map(({ r, color }) => {
    const a = (at / total) * Math.PI * 2;
    at += r.total;
    const b = (at / total) * Math.PI * 2;
    return { r, color, a, b };
  });
  const describe = (r: CategoryStat) =>
    `${r.label}: ${formatEUR(r.total)} (${percent.format(r.total / total)})`;

  return (
    <DrawIn className="relative mx-auto size-44">
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label={slices.map((s) => describe(s.r)).join(", ")}
        className="sweep size-full"
      >
        {slices.length === 1 ? (
          // One category: a full ring (an arc from 0 to 2π draws nothing).
          <circle
            cx={R}
            cy={R}
            r={(R + INNER) / 2}
            fill="none"
            stroke={slices[0].color}
            strokeWidth={R - INNER}
          >
            <title>{describe(slices[0].r)}</title>
          </circle>
        ) : (
          slices.map((s) => (
            <path
              key={s.r.label}
              d={slice(s.a, s.b)}
              fill={s.color}
              // A 2px surface gap between neighbours.
              stroke="var(--color-card)"
              strokeWidth={2}
              strokeLinejoin="round"
              className="transition-opacity hover:opacity-80"
            >
              <title>{describe(s.r)}</title>
            </path>
          ))
        )}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xs text-muted-foreground">Samen</span>
        <span className="font-display text-lg font-bold tabular-nums">{formatEUR(total)}</span>
      </div>
    </DrawIn>
  );
}
