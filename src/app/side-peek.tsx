import { cache } from "react";
import { formatDay, formatEUR } from "@/lib/format";
import { loadMoneyAhead } from "@/lib/money-ahead";
import { todayKey } from "@/lib/month";
import { upcoming } from "@/lib/upcoming";
import { addDays } from "@/lib/wealth-rules";
import { cn } from "@/lib/utils";

/** Both menus show it (the sidebar and the phone's drawer), so it's read once. */
const readAhead = cache((userId: number, today: string, through: string) =>
  // It stands beside every page: when it can't be read, the page still works.
  loadMoneyAhead(userId, today, through).catch(() => null),
);

/** On top of the menu: what the linked account holds and what comes next. */
export async function SidePeek({ userId }: { userId: number }) {
  const today = todayKey();
  const through = addDays(today, 31);
  const ahead = await readAhead(userId, today, through);
  if (!ahead) return null;
  const balance = ahead.balanceOn?.(today) ?? null;
  const next = upcoming(ahead.input, today, through).items.slice(0, 3);
  if (balance === null && next.length === 0) return null;

  return (
    <>
      {balance !== null ? (
        <>
          <p className="truncate text-sm text-muted-foreground">{ahead.account?.name}</p>
          <p className={cn("font-display text-[1.75rem] font-bold leading-tight tracking-tight tabular-nums", balance < 0 && "text-[var(--color-negative)]")}>
            {formatEUR(balance)}
          </p>
        </>
      ) : null}
      {next.length > 0 ? (
        <ul aria-label="Komt eraan" className="mt-3 space-y-1.5 text-[13px]">
          {next.map((i, n) => (
            <li key={n} className="flex items-baseline gap-2">
              <span className="w-12 shrink-0 text-muted-foreground tabular-nums">{formatDay(i.day, i.day)}</span>
              <span className="min-w-0 flex-1 truncate">{i.name}</span>
              <span className={cn("shrink-0 tabular-nums", i.amount > 0 && "text-[var(--color-positive)]")}>
                {i.amount > 0 ? "+" : ""}
                {formatEUR(i.amount)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
