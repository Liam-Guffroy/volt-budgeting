import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { shiftMonth, type MonthKey } from "@/lib/month";
import { cn } from "@/lib/utils";
import { MonthPicker } from "./month-picker";

/**
 * Month switcher. Plain links (not client state) so each month is a real URL —
 * shareable, bookmarkable, and back/forward works. The month in the middle
 * opens a picker for months further away. `basePath` is the page the links
 * stay on ("/planner" for the planner, "/statistieken" for the statistics).
 *
 * "Back to this month" lives in the picker and in the page header, which
 * stays in view while scrolling.
 */
export function MonthNav({
  month,
  basePath,
}: {
  month: MonthKey;
  basePath: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <Link
        href={`${basePath}?month=${shiftMonth(month, -1)}`}
        aria-label="Vorige maand"
        className={cn(buttonVariants({ variant: "outline", size: "icon" }))}
      >
        <ChevronLeft />
      </Link>

      <MonthPicker key={month} month={month} basePath={basePath} />

      <Link
        href={`${basePath}?month=${shiftMonth(month, 1)}`}
        aria-label="Volgende maand"
        className={cn(buttonVariants({ variant: "outline", size: "icon" }))}
      >
        <ChevronRight />
      </Link>
    </div>
  );
}
