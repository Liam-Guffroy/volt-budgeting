import Link from "next/link";
import { Card } from "@/components/ui/card";
import type { AgendaEvent } from "@/lib/agenda";
import { formatEUR } from "@/lib/format";
import { daysIn, monthBounds, monthText, type DayKey } from "@/lib/month";
import { heat, type Level } from "@/lib/spending";
import { cn } from "@/lib/utils";
import { HeatLegend } from "./heat-legend";

/**
 * Twelve months at a glance: how much each past day cost, which days ahead have something on them, what goes out
 * and comes in, and what that leaves. A month opens in the month view.
 */
export function YearView({
  year,
  today,
  events,
  planned,
  balances,
  levels,
}: {
  year: number;
  today: DayKey;
  events: AgendaEvent[];
  /** Days with an appointment, a task or a birthday. */
  planned: DayKey[];
  balances: Record<DayKey, number>;
  /** How dear each past day was. */
  levels: Record<DayKey, Level>;
}) {
  const busy = new Set([...events.map((e) => e.day), ...planned].filter((day) => day > today));
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const short = Object.entries(balances).some(([day, v]) => day > today && day.startsWith(String(year)) && v < 0);

  return (
    <div>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {months.map((month) => {
          const mine = events.filter((e) => e.kind !== "goal" && e.day.startsWith(month));
          const out = mine.reduce((t, e) => t + Math.min(e.amount, 0), 0);
          const inn = mine.reduce((t, e) => t + Math.max(e.amount, 0), 0);
          const end = balances[monthBounds(month).last];
          const lead = (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7;
          const name = monthText(month).split(" ")[0];
          return (
            <li key={month} className="min-w-0">
              <Link
                href={`/agenda?month=${month}`}
                className="press block h-full rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card
                  className={cn(
                    "flex h-full gap-4 p-4 hover:bg-muted",
                    month === today.slice(0, 7) && "ring-2 ring-inset ring-primary",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display font-bold first-letter:uppercase">{name}</h2>
                    <dl className="mt-2 space-y-0.5 text-sm tabular-nums">
                      <Figure label="Uit" value={formatEUR(-out || 0)} />
                      <Figure label="In" value={formatEUR(inn)} />
                      {end !== undefined ? <Figure label="Saldo" value={formatEUR(end)} negative={end < 0} strong /> : null}
                    </dl>
                  </div>
                  <div aria-hidden className="grid h-fit shrink-0 grid-cols-7 gap-[3px] pt-1.5">
                    {Array.from({ length: daysIn(month) }, (_, i) => {
                      const day = `${month}-${String(i + 1).padStart(2, "0")}`;
                      return (
                        <span
                          key={day}
                          style={{ gridColumnStart: i === 0 ? lead + 1 : undefined, background: heat(levels[day]) }}
                          className={cn(
                            "size-2.5 rounded-[3px]",
                            day > today && balances[day] < 0
                              ? "bg-[var(--color-negative)]"
                              : busy.has(day)
                                ? "bg-primary"
                                : "bg-foreground/10",
                            day === today && "outline outline-2 outline-offset-1 outline-foreground",
                          )}
                        />
                      );
                    })}
                  </div>
                </Card>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {Object.keys(levels).length > 0 ? <HeatLegend /> : null}
        {busy.size > 0 ? <Key className="bg-primary">Gepland</Key> : null}
        {short ? <Key className="bg-[var(--color-negative)]">Onder nul</Key> : null}
      </div>
    </div>
  );
}

function Figure({ label, value, negative, strong }: { label: string; value: string; negative?: boolean; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("truncate", strong && "font-medium", negative && "text-[var(--color-negative)]")}>{value}</dd>
    </div>
  );
}

function Key({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className={cn("size-2.5 rounded-[3px]", className)} />
      {children}
    </span>
  );
}
