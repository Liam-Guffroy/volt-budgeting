import { cn } from "@/lib/utils";

/** "de 1e", or "de laatste dag" for 31, which every month clamps to its end. */
export const dayLabel = (day: number) => (day === 31 ? "de laatste dag" : `de ${day}e`);

/** Pick a day of the month, or none. */
export function DaySelect({
  id,
  name,
  defaultValue,
  className,
}: {
  id?: string;
  name: string;
  defaultValue?: number | null;
  className?: string;
}) {
  return (
    <select
      id={id}
      name={name}
      defaultValue={defaultValue ?? ""}
      className={cn(
        "h-11 w-full rounded-2xl border border-transparent bg-muted px-4 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <option value="">Geen dag</option>
      {Array.from({ length: 31 }, (_, i) => (
        <option key={i} value={i + 1}>
          {i === 30 ? "Laatste dag" : `De ${i + 1}e`}
        </option>
      ))}
    </select>
  );
}
