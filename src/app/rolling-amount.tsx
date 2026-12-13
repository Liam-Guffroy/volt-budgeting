"use client";

import { formatEUR } from "@/lib/format";
import { cn } from "@/lib/utils";

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

/**
 * A euro amount whose digits roll like an odometer when it changes, e.g. the
 * green card's total after you add a cost. Positions are counted from the
 * right, so the cents stay put when the amount gains a digit. Screen readers
 * get the plain amount. No rolling with reduced motion (globals.css).
 */
export function RollingAmount({ value, className }: { value: number; className?: string }) {
  const text = formatEUR(value);
  const chars = Array.from(text);

  return (
    <span className={cn("inline-flex whitespace-pre leading-none tabular-nums", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="inline-flex">
        {chars.map((ch, i) => {
          const key = chars.length - i;
          const digit = DIGITS.indexOf(ch);
          if (digit < 0) return <span key={key}>{ch}</span>;
          return (
            <span key={key} className="roll-digit">
              <span style={{ translate: `0 -${digit}em` }}>
                {DIGITS.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
