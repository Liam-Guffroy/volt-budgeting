"use client";

import type { Frequency } from "@/lib/budget";
import { DatePicker } from "./date-picker";
import { DaySelect } from "./day-select";

/**
 * When a fixed cost goes off: a monthly one on a day of the month, any other
 * from a date. Optional; it's what lets /vermogen follow the account.
 */
export function PayWhen({
  id,
  frequency,
  payDay,
  nextDue,
}: {
  id: string;
  frequency: Frequency;
  payDay?: number | null;
  nextDue?: string | null;
}) {
  const monthly = frequency === "monthly";
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <label htmlFor={id} className="text-sm text-muted-foreground">
        {monthly ? "Gaat af op" : "Volgende keer op"}
      </label>
      {monthly ? (
        <DaySelect key="day" id={id} name="payDay" defaultValue={payDay} className="w-40" />
      ) : (
        <DatePicker key="date" id={id} name="nextDue" defaultValue={nextDue ?? ""} optional placeholder="Geen" className="w-48" />
      )}
      <span className="text-xs text-muted-foreground">optioneel</span>
    </div>
  );
}
