"use client";

import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { FoldCardProps } from "./fold-card";
import { useFold } from "./use-fold";

/** The client half of FoldCard, which knows whether it was left folded. */
export function FoldCardView({
  id,
  title,
  description,
  summary,
  className,
  children,
  initialOpen,
  usuallyOpen,
}: FoldCardProps & { initialOpen: boolean; usuallyOpen: boolean }) {
  const { open, toggle, fold } = useFold(id, initialOpen, usuallyOpen);
  const contentId = useId();

  return (
    // Folded, it doesn't stretch to the height of the card next to it.
    <Card id={id} className={cn("min-w-0 scroll-mt-24 p-6 lg:scroll-mt-8", !open && "self-start", className)}>
      {/* The whole heading is the button, though only the title names it. */}
      <div className="group relative flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-bold">
            <button
              type="button"
              onClick={toggle}
              aria-expanded={open}
              aria-controls={contentId}
              className="text-left after:absolute after:-inset-2 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
            >
              {title}
            </button>
          </h2>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {summary && !open ? (
          <span className="shrink-0 pt-0.5 font-medium tabular-nums">{summary}</span>
        ) : null}
        <ChevronDown
          aria-hidden
          className={cn(
            "mt-1 size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:text-foreground motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </div>
      <div id={contentId} className="fold" {...fold}>
        <div>
          <div className="pt-5">{children}</div>
        </div>
      </div>
    </Card>
  );
}
