import Link from "next/link";
import { formatDay } from "@/lib/format";
import { loadMoneyAhead } from "@/lib/money-ahead";
import { monthBounds, monthText, todayKey, type DayKey } from "@/lib/month";
import { spendingLevels, heat } from "@/lib/spending";
import { loadSpent } from "@/lib/spent";
import { upcoming } from "@/lib/upcoming";
import { addDays } from "@/lib/wealth-rules";
import { cn } from "@/lib/utils";

/**
 * This month in the sidebar: past days in the agenda's colours, days with
 * something still to come in green. A day opens in the agenda.
 */
export async function SideMonth({ userId }: { userId: number }) {
  const today = todayKey();
  const month = today.slice(0, 7);
  const { first, last } = monthBounds(month);
  // It stands beside every page: when it can't be read, the page still works.
  const read = await Promise.all([
    loadSpent(userId, `${today.slice(0, 4)}-01-01`, today),
    loadMoneyAhead(userId, today, last),
  ]).catch(() => null);
  if (!read) return null;
  const levels = spendingLevels(read[0]);
  const busy = new Set(upcoming(read[1].input, today, last).items.map((i) => i.day));
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const days: DayKey[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);

  return (
    <>
      <p className="mb-2 text-[13px] font-semibold first-letter:uppercase">{monthText(month)}</p>
      <ol className="grid grid-cols-7 gap-0.5 text-center text-xs tabular-nums">
        {days.map((day, i) => (
          <li key={day} style={i === 0 ? { gridColumnStart: lead + 1 } : undefined}>
            <Link
              href={`/agenda?dag=${day}`}
              prefetch={false}
              aria-label={`${formatDay(day, today)}${busy.has(day) ? ", iets gepland" : ""}`}
              aria-current={day === today ? "date" : undefined}
              style={{ background: day === today ? undefined : heat(levels[day], true) }}
              className={cn(
                "flex h-7 items-center justify-center rounded-lg hover:outline-2 hover:outline-ring focus-visible:outline-2 focus-visible:outline-ring",
                day === today
                  ? "bg-primary font-semibold text-primary-foreground"
                  : busy.has(day)
                    ? "bg-primary/15 font-semibold text-primary"
                    : !levels[day] && "text-muted-foreground",
              )}
            >
              {i + 1}
            </Link>
          </li>
        ))}
      </ol>
    </>
  );
}
