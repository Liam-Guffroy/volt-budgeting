"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { ValueChart, type ChartPoint } from "./value-chart";

/**
 * A row of the holdings table that opens to show that holding's value over
 * time. The name cell is a button (keyboard and screen readers); a tap
 * anywhere on the row does the same.
 */
export function HoldingRow({
  name,
  label,
  cells,
  points,
  investedLabel,
}: {
  /** Content of the first cell, under the button. */
  name: React.ReactNode;
  /** Plain name, for the chart's description. */
  label: string;
  /** The other cells of the row. */
  cells: React.ReactNode;
  points: ChartPoint[];
  investedLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const canOpen = points.length > 1;
  return (
    <>
      <tr
        className={cn(canOpen && "cursor-pointer transition-colors hover:bg-muted/50")}
        onClick={(e) => {
          if (!canOpen || (e.target as HTMLElement).closest("button")) return;
          setOpen((o) => !o);
        }}
      >
        <td className="py-2.5 align-top">
          {canOpen ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={id}
              onClick={() => setOpen((o) => !o)}
              className="group flex w-full items-start gap-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="min-w-0 flex-1">{name}</span>
              <ChevronDown
                aria-hidden
                className={cn(
                  "mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
                  open && "rotate-180",
                )}
              />
            </button>
          ) : (
            name
          )}
        </td>
        {cells}
      </tr>
      {open ? (
        <tr id={id}>
          <td colSpan={3} className="pb-5 pt-1">
            <ValueChart points={points} investedLabel={investedLabel} compact name={label} />
          </td>
        </tr>
      ) : null}
    </>
  );
}
