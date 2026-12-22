import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { DayKey } from "@/lib/month";
import { cn } from "@/lib/utils";
import { SlidingPill } from "../motion/sliding-pill";

export type AgendaMode = "week" | "maand" | "jaar";

const MODES: { mode: AgendaMode; label: string; href: (day: DayKey) => string }[] = [
  { mode: "week", label: "Week", href: (day) => `/agenda?week=${day}` },
  { mode: "maand", label: "Maand", href: (day) => `/agenda?month=${day.slice(0, 7)}` },
  { mode: "jaar", label: "Jaar", href: (day) => `/agenda?jaar=${day.slice(0, 4)}` },
];

/** Week, month or year; each opens around `day`, where you are now. */
export function ViewSwitch({ mode, day }: { mode: AgendaMode; day: DayKey }) {
  return (
    <nav aria-label="Weergave" className="flex rounded-full bg-card p-1 dark:border dark:border-border">
      {MODES.map((m) => {
        const current = m.mode === mode;
        return (
          <Link
            key={m.mode}
            href={m.href(day)}
            aria-current={current ? "page" : undefined}
            className={cn(
              "press relative isolate flex h-9 items-center rounded-full px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11",
              current ? "text-nav-active" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {current ? <SlidingPill group="agenda" className="bg-nav" /> : null}
            {m.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** One step back or ahead, with what's on screen in between. */
export function StepNav({
  label,
  detail,
  previous,
  next,
  unit,
}: {
  label: string;
  detail?: string;
  previous: string;
  next: string;
  unit: "week" | "jaar";
}) {
  const arrow = cn(buttonVariants({ variant: "outline", size: "icon" }));
  return (
    <div className="flex items-center gap-2">
      <Link href={previous} aria-label={unit === "week" ? "Vorige week" : "Vorig jaar"} className={arrow}>
        <ChevronLeft />
      </Link>
      <p className="px-2 text-center font-medium tabular-nums">
        {label}
        {detail ? <span className="block text-sm font-normal text-muted-foreground sm:ml-2 sm:inline">{detail}</span> : null}
      </p>
      <Link href={next} aria-label={unit === "week" ? "Volgende week" : "Volgend jaar"} className={arrow}>
        <ChevronRight />
      </Link>
    </div>
  );
}
