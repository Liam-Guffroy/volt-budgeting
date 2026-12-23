import { heat, type Level } from "@/lib/spending";

const LEVELS: Level[] = [1, 2, 3, 4];

/** What the colour of a past day says. */
export function HeatLegend({ soft }: { soft?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      Goedkope dag
      <span aria-hidden className="flex gap-0.5">
        {LEVELS.map((l) => (
          <span key={l} className="size-2.5 rounded-[3px]" style={{ background: heat(l, soft) }} />
        ))}
      </span>
      dure dag
    </span>
  );
}
