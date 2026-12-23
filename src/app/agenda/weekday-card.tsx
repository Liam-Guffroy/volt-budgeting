import { formatEUR } from "@/lib/format";
import { FoldCard } from "../fold-card";
import { DrawIn } from "../motion/draw-in";

const NAMES = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag", "Zaterdag", "Zondag"];

/** What each weekday costs on average. */
export function WeekdayCard({ averages, year }: { averages: number[]; year: number }) {
  const top = Math.max(...averages);
  if (top <= 0) return null;
  return (
    <FoldCard
      id="agenda-weekdagen"
      title="Gemiddeld per weekdag"
      description={`Wat je in ${year} op zo’n dag uitgaf, zonder je vaste kosten.`}
      summary={`${NAMES[averages.indexOf(top)]} is het duurst`}
    >
      <DrawIn>
        <ul className="space-y-2.5">
          {averages.map((v, i) => (
            <li key={NAMES[i]} className="grid grid-cols-[5.5rem_minmax(0,1fr)_5rem] items-center gap-3 text-sm">
              <span>{NAMES[i]}</span>
              <span aria-hidden className="h-2.5 rounded-full bg-muted">
                <span
                  className="grow-x block h-full rounded-full bg-[var(--color-chart-2)]"
                  style={{ width: `${(v / top) * 100}%` }}
                />
              </span>
              <span className="text-right font-medium tabular-nums">{formatEUR(v)}</span>
            </li>
          ))}
        </ul>
      </DrawIn>
    </FoldCard>
  );
}
