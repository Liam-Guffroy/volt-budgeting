import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The rest of a long list, behind "Toon nog 12". A native disclosure: works
 * without script and with the keyboard, and slides open (globals.css).
 */
export function ShowMore({
  count,
  className,
  children,
}: {
  count: number;
  /** For the button, e.g. its padding. */
  className?: string;
  children: React.ReactNode;
}) {
  if (count <= 0) return null;
  return (
    <details className="group">
      <summary
        className={cn(
          "flex cursor-pointer list-none items-center gap-1 py-3 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden",
          className,
        )}
      >
        <span className="group-open:hidden">Toon nog {count}</span>
        <span className="hidden group-open:inline">Minder tonen</span>
        <ChevronDown
          aria-hidden
          className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      {children}
    </details>
  );
}
