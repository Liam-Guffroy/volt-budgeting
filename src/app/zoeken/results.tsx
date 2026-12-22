"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDay, formatEUR } from "@/lib/format";
import { formatMonth } from "@/lib/month";
import { cn } from "@/lib/utils";
import { moreEntries } from "./actions";
import type { EntryKind, FoundEntry } from "./search";

/**
 * The found entries under their months. "Toon meer" fetches only the next page
 * and adds it below, so a long history never loads in one go.
 */
export function Results({
  first,
  total,
  query,
  kind,
}: {
  first: FoundEntry[];
  total: number;
  query: string;
  kind: EntryKind;
}) {
  const [more, setMore] = useState<FoundEntry[]>([]);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const shown = [...first, ...more];

  // Grouped under their month, in the order they come (newest first).
  const months: { month: string; entries: FoundEntry[] }[] = [];
  for (const e of shown) {
    const month = e.date.slice(0, 7);
    const last = months[months.length - 1];
    if (last?.month === month) last.entries.push(e);
    else months.push({ month, entries: [e] });
  }

  const loadMore = () =>
    startTransition(async () => {
      setFailed(false);
      try {
        const { date, id, kind: lastKind } = shown[shown.length - 1];
        const next = await moreEntries({ query, kind, after: { date, id, kind: lastKind } });
        if (next.length === 0) setDone(true);
        setMore((m) => [...m, ...next]);
      } catch {
        setFailed(true);
      }
    });

  return (
    <>
      {months.map(({ month, entries }) => (
        <section key={month}>
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h2 className="font-display text-lg font-bold">{formatMonth(month)}</h2>
            <Link
              href={`/?month=${month}`}
              prefetch={false}
              className="hit-lg text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Open in planner
            </Link>
          </div>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-border">
              {entries.map((e) => (
                <li key={`${e.kind}-${e.id}`} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{e.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {e.kind === "kosten" ? "Eenmalige kost" : "Eenmalig inkomen"} op{" "}
                      <time dateTime={e.date}>{formatDay(e.date)}</time>
                      {e.note ? `, ${e.note}` : ""}
                    </p>
                  </div>
                  <p
                    className={cn(
                      "tabular-nums font-medium",
                      e.kind === "inkomsten" && "text-[var(--color-positive)]",
                    )}
                  >
                    {e.kind === "inkomsten" ? "+ " : ""}
                    {formatEUR(e.amount)}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ))}

      {total > first.length ? (
        <div className="flex flex-col items-center gap-3">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {shown.length.toLocaleString("nl-BE")} van {total.toLocaleString("nl-BE")} posten getoond
          </p>
          {failed ? (
            <p role="alert" className="text-sm text-[var(--color-negative)]">
              Laden is niet gelukt. Probeer het opnieuw.
            </p>
          ) : null}
          {!done && shown.length < total ? (
            <Button type="button" variant="outline" onClick={loadMore} disabled={pending}>
              {pending ? "Laden…" : "Toon meer"}
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
