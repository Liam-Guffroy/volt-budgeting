import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap press rounded-full text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:opacity-90",
        // Every button has a fill, so it reads as something to press: a white
        // pill with an outline for secondary actions (green icons), a soft
        // grey-green for the quiet ones.
        outline:
          "border border-border bg-card text-foreground hover:bg-muted [&_svg]:text-primary",
        ghost: "bg-foreground/[0.06] hover:bg-foreground/10",
      },
      size: {
        default: "h-11 px-5",
        sm: "h-9 px-4 pointer-coarse:h-11",
        // 40px to look at, 48px to hit (.hit in globals.css).
        icon: "hit h-10 w-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
);
Button.displayName = "Button";
