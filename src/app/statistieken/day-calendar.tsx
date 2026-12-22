import Link from "next/link";
import { formatDay, formatEUR } from "@/lib/format";
import { daysIn, type DayKey, type MonthKey } from "@/lib/month";
import { dayOf, type DatedEntry } from "@/lib/stats";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["ma", "di", "wo", "do", "vr", "za", "zo"];
const whole = new Intl.NumberFormat("nl-BE", { maximumFractionDigits: 0 });

/**
 * The month as a calendar: what each day cost, deeper blue for more. The
 * amount is written in every day, so the colour only helps to scan. A day
 * with costs opens them in search.
 */
export function DayCalendar({
  costs,
  month,
  today,
}: {
  costs: DatedEntry[];
  month: MonthKey;
  today: DayKey;
}) {
  const totals = new Map<number, number>();
  for (const c of costs) totals.set(dayOf(c.date), (totals.get(dayOf(c.date)) ?? 0) + c.amount);
  const top = Math.max(...totals.values(), 0);
  // Monday first: getUTCDay() counts from Sunday.
  const lead = (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7;

  return (
    <div>
      <div aria-hidden className="mb-1 grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
        {WEEKDAYS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <ol className="grid grid-cols-7 gap-1">
        {Array.from({ length: daysIn(month) }, (_, i) => {
          const day = `${month}-${String(i + 1).padStart(2, "0")}`;
          const total = totals.get(i + 1) ?? 0;
          const cell = cn(
            "flex h-12 flex-col items-start justify-between rounded-lg p-1 text-xs tabular-nums sm:h-14 sm:p-1.5",
            day === today && "ring-2 ring-inset ring-primary",
          );
          return (
            <li key={day} style={i === 0 ? { gridColumnStart: lead + 1 } : undefined}>
              {total > 0 ? (
                <Link
                  href={`/zoeken?soort=kosten&van=${day}&tot=${day}`}
                  prefetch={false}
                  title={`${formatDay(day)}: ${formatEUR(total)}`}
                  aria-label={`${formatDay(day)}, ${formatEUR(total)}`}
                  className={cn(cell, "press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
                  style={{
                    // The root keeps small days apart when one day was huge.
                    background: `color-mix(in oklab, var(--color-chart-1) ${Math.round(12 + 33 * Math.sqrt(total / top))}%, transparent)`,
                  }}
                >
                  <span className="text-muted-foreground">{i + 1}</span>
                  <span className="self-end font-medium">{whole.format(Math.max(1, total))}</span>
                </Link>
              ) : (
                <span className={cn(cell, "text-muted-foreground")}>{i + 1}</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
