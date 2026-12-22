"use client";

import { useId } from "react";
import { ChevronRight } from "lucide-react";
import type { SectionId } from "@/lib/collapse";
import { cn } from "@/lib/utils";
import { useFold } from "./use-fold";

/**
 * A planner section that folds away to its header line.
 *
 * The header follows the WAI-ARIA disclosure pattern — a button inside the
 * heading, with aria-expanded/aria-controls. `summary` (e.g. the section total)
 * stays visible when collapsed, so a folded section still tells you its number.
 * Content is folded away rather than unmounted, so a half-typed entry
 * survives a fold and unfold. It slides open and shut (.fold in globals.css);
 * while shut it is `inert`, so it can't be tabbed into or read out.
 *
 * `defaultOpen` comes from the server-read cookie (see lib/collapse.ts), so the
 * first render already matches what you left it as.
 */
export function Collapsible({
  id,
  title,
  description,
  summary,
  defaultOpen,
  children,
}: {
  id: SectionId;
  title: string;
  description?: string;
  summary?: string;
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const { open, toggle, fold } = useFold(id, defaultOpen);
  const contentId = useId();

  return (
    // scroll-margin keeps a linked section clear of the sticky header.
    <section id={id} className="scroll-mt-24 lg:scroll-mt-8">
      <h2>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={contentId}
          className="flex w-full items-center gap-2 rounded-lg text-left pointer-coarse:-my-2.5 pointer-coarse:py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight
            aria-hidden
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-90",
            )}
          />
          <span className="font-display text-base font-bold sm:text-lg">{title}</span>
          {summary ? (
            <span className="ml-auto pl-3 text-sm tabular-nums text-muted-foreground">
              {summary}
            </span>
          ) : null}
        </button>
      </h2>

      <div
        id={contentId}
        className="fold"
        {...fold}
      >
        <div>
          <div className="space-y-4 pt-4">
            {description ? (
              <p className="-mt-3 pl-6 text-sm text-muted-foreground">{description}</p>
            ) : null}
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}
