"use client";

import { useState } from "react";
import { axisEUR } from "@/lib/format";
import { niceScale } from "@/lib/stats";
import { cn } from "@/lib/utils";
import { DrawIn } from "../motion/draw-in";

const euro = new Intl.NumberFormat("nl-BE", { style: "currency", currency: "EUR" });
const euroRound = new Intl.NumberFormat("nl-BE", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});
const dayLabel = new Intl.DateTimeFormat("nl-BE", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const monthLabel = new Intl.DateTimeFormat("nl-BE", { month: "short", timeZone: "UTC" });
const signed = (n: number) => (n > 0.005 ? "+" : "") + euro.format(n);
const date = (day: string) => new Date(`${day}T00:00:00Z`);

export interface ChartPoint {
  day: string;
  value: number;
  /** Leave out on every point for a chart of the value alone. */
  invested?: number;
  /** What the value is made of, listed in the tooltip. */
  parts?: { label: string; amount: number }[];
}

/**
 * The account's value over time (accent line with a wash under it) against
 * what was put in (grey line): the gap between them is the result. A
 * crosshair snaps to the nearest point and one tooltip lists both; arrow keys
 * do the same when the plot has focus. A table view lists every point.
 */
export function ValueChart({
  points,
  investedLabel = "Ingelegd",
  valueLabel = "Waarde",
  compact,
  name,
}: {
  points: ChartPoint[];
  investedLabel?: string;
  valueLabel?: string;
  /** Lower, for inside a table row. */
  compact?: boolean;
  /** What the chart is about, for screen readers (default: the whole account). */
  name?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2) return null;

  const n = points.length;
  const withInvested = points.some((p) => p.invested !== undefined);
  // The scale always includes 0, and goes below it when the value does.
  const { lo, hi, ticks } = niceScale(points.flatMap((p) => [p.value, p.invested ?? 0]));
  const axisLabel = axisEUR(ticks);
  const x = (i: number) => (i / (n - 1)) * 100;
  const y = (v: number) => (hi > lo ? ((v - lo) / (hi - lo)) * 100 : 0);
  const path = (key: "value" | "invested") =>
    points
      .map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(3)} ${(100 - y(p[key] ?? 0)).toFixed(3)}`)
      .join(" ");
  const valuePath = path("value");
  const areaPath = `${valuePath} L100 ${100 - y(0)} L0 ${100 - y(0)} Z`;
  const last = points[n - 1];
  const clamp = (i: number) => Math.max(0, Math.min(n - 1, i));

  // X axis: years for long spans, months for shorter ones.
  const years = new Set(points.map((p) => p.day.slice(0, 4)));
  const xTicks: { i: number; label: string }[] = [];
  points.forEach((p, i) => {
    const prev = points[i - 1];
    if (!prev) return;
    if (years.size > 2) {
      if (p.day.slice(0, 4) !== prev.day.slice(0, 4)) xTicks.push({ i, label: p.day.slice(0, 4) });
    } else if (p.day.slice(0, 7) !== prev.day.slice(0, 7)) {
      const m = Number(p.day.slice(5, 7));
      if (n > 200 ? m % 3 === 1 : true) {
        xTicks.push({ i, label: m === 1 ? p.day.slice(0, 4) : monthLabel.format(date(p.day)) });
      }
    }
  });

  const h = hover !== null ? points[hover] : null;

  return (
    <DrawIn>
    <figure className="space-y-3">
      {withInvested ? (
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        <span className="flex items-center gap-2">
          <span aria-hidden className="h-0.5 w-4 rounded-full bg-chart-up" />
          {valueLabel}
        </span>
        <span className="flex items-center gap-2 text-muted-foreground">
          <span aria-hidden className="h-0.5 w-4 rounded-full bg-muted-foreground/60" />
          {investedLabel}
        </span>
      </div>
      ) : null}

      <div className="flex">
        <div className={cn("relative w-16 shrink-0", compact ? "h-44" : "h-64 sm:h-72")} aria-hidden>
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute right-2 translate-y-1/2 text-xs tabular-nums text-muted-foreground"
              style={{ bottom: `${y(t)}%` }}
            >
              {axisLabel(t)}
            </span>
          ))}
        </div>

        <div
          tabIndex={0}
          role="group"
          aria-label={`${valueLabel === "Waarde" ? `Waarde van ${name ?? "je beleggingen"}` : valueLabel} door de tijd. Gebruik de pijltjestoetsen om een datum te kiezen.`}
          className={cn(
            "relative flex-1 cursor-crosshair touch-pan-y rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring",
            compact ? "h-44" : "h-64 sm:h-72",
          )}
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            setHover(clamp(Math.round(((e.clientX - rect.left) / rect.width) * (n - 1))));
          }}
          onPointerLeave={() => setHover(null)}
          onFocus={() => setHover((v) => v ?? n - 1)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            const stepSize = e.shiftKey ? 10 : 1;
            setHover((v) => clamp((v ?? n - 1) + (e.key === "ArrowRight" ? stepSize : -stepSize)));
          }}
        >
          {ticks.map((t) => (
            <div
              key={t}
              aria-hidden
              className={cn(
                "absolute inset-x-0 border-t",
                t === 0 ? "border-muted-foreground/50" : "border-border",
              )}
              style={{ bottom: `${y(t)}%` }}
            />
          ))}

          <svg
            aria-hidden
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="wipe-in absolute inset-0 h-full w-full overflow-visible"
          >
            {withInvested ? (
              <path
                d={path("invested")}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                className="stroke-muted-foreground/60"
              />
            ) : null}
            <path d={areaPath} className="fill-chart-up/10" />
            <path
              d={valuePath}
              fill="none"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              className="stroke-chart-up"
            />
          </svg>

          <div className="after-wipe pointer-events-none absolute inset-0">
          <span
            aria-hidden
            className="absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-chart-up ring-2 ring-card"
            style={{ left: "100%", bottom: `${y(last.value)}%` }}
          />
          {hover === null ? (
            <span
              aria-hidden
              className="absolute mb-2.5 -translate-x-full whitespace-nowrap text-xs font-semibold"
              style={{ left: "100%", bottom: `${y(last.value)}%` }}
            >
              {euroRound.format(last.value)}
            </span>
          ) : null}
          </div>

          {h && hover !== null ? (
            <>
              <div
                aria-hidden
                className="absolute inset-y-0 w-px bg-muted-foreground/60"
                style={{ left: `${x(hover)}%` }}
              />
              <span
                aria-hidden
                className="absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-chart-up ring-2 ring-card"
                style={{ left: `${x(hover)}%`, bottom: `${y(h.value)}%` }}
              />
              <div
                role="status"
                className={cn(
                  "pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-lg border border-border bg-card px-3 py-2 shadow-md",
                  x(hover) > 55 ? "-translate-x-full" : "",
                )}
                style={{ left: `${x(hover)}%`, marginLeft: x(hover) > 55 ? -10 : 10 }}
              >
                <p className="mb-1 text-xs text-muted-foreground">{dayLabel.format(date(h.day))}</p>
                <Row keyClass="bg-chart-up" value={euro.format(h.value)} name={valueLabel.toLowerCase()} />
                {h.invested !== undefined ? (
                  <>
                    <Row
                      keyClass="bg-muted-foreground/60"
                      value={euro.format(h.invested)}
                      name={investedLabel.toLowerCase()}
                    />
                    <p
                      className={cn(
                        "mt-1 text-xs font-medium tabular-nums",
                        h.value - h.invested >= 0
                          ? "text-[var(--color-positive)]"
                          : "text-[var(--color-negative)]",
                      )}
                    >
                      {signed(h.value - h.invested)} verschil
                    </p>
                  </>
                ) : null}
                {h.parts?.map((p) => (
                  <p key={p.label} className="mt-0.5 flex justify-between gap-4 text-xs tabular-nums">
                    <span className="text-muted-foreground">{p.label}</span>
                    <span>{euro.format(p.amount)}</span>
                  </p>
                ))}
              </div>
            </>
          ) : null}
        </div>
      </div>

      <div className="relative ml-16 h-4" aria-hidden>
        {xTicks.map((t) => (
          <span
            key={t.i}
            className="absolute -translate-x-1/2 text-xs tabular-nums text-muted-foreground"
            style={{ left: `${x(t.i)}%` }}
          >
            {t.label}
          </span>
        ))}
      </div>

      <details className="text-sm">
        <summary className="-mx-2 w-fit cursor-pointer rounded-lg px-2 text-muted-foreground hover:text-foreground pointer-coarse:py-3">
          Bekijk als tabel
        </summary>
        <div className="mt-2 max-h-80 overflow-y-auto">
          <table className="w-full">
            <caption className="sr-only">
              {withInvested ? `${valueLabel} en ingelegd geld per datum` : `${valueLabel} per datum`}
            </caption>
            <thead className="sticky top-0 bg-card">
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 font-medium">Datum</th>
                <th className="py-1 text-right font-medium">{valueLabel}</th>
                {withInvested ? <th className="py-1 text-right font-medium">{investedLabel}</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {[...points].reverse().map((p) => (
                <tr key={p.day}>
                  <td className="py-1 tabular-nums">{dayLabel.format(date(p.day))}</td>
                  <td className="py-1 text-right tabular-nums">{euro.format(p.value)}</td>
                  {withInvested ? (
                    <td className="py-1 text-right tabular-nums">{euro.format(p.invested ?? 0)}</td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
    </DrawIn>
  );
}

function Row({ keyClass, value, name }: { keyClass: string; value: string; name: string }) {
  return (
    <p className="flex items-center gap-2 text-sm">
      <span aria-hidden className={cn("h-0.5 w-3 rounded-full", keyClass)} />
      <span className="font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted-foreground">{name}</span>
    </p>
  );
}
