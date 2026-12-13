import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "flex h-11 w-full rounded-2xl border border-transparent bg-muted px-4 text-sm transition-colors placeholder:text-muted-foreground focus-visible:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-negative aria-invalid:ring-2 aria-invalid:ring-negative/30 disabled:opacity-50",
      className
    )}
    {...props}
  />
));
Input.displayName = "Input";
