import * as React from "react";
import { cn } from "@/lib/utils";

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        // White on the sage ground needs no outline; the dark theme keeps a
        // faint one, where the step between ground and card is smaller.
        "rounded-3xl border border-transparent bg-card dark:border-border",
        className
      )}
      {...props}
    />
  );
}
