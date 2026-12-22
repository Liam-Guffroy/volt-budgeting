import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatEUR } from "@/lib/format";
import type { ListSort, SortableList } from "@/lib/list-sort";
import { defaultDayFor, monthBounds, type MonthKey } from "@/lib/month";
import type { QuickAddSet } from "@/lib/quick-adds";
import { cn } from "@/lib/utils";
import { setListSort, type FormState } from "./actions";
import { OneTimeForm } from "./one-time-form";
import { OneTimeRow, type DatedOneTimeEntry } from "./one-time-row";
import { AnimatedList } from "./motion/animated-list";
import { ShowMore } from "./show-more";

const ORDERS: { value: ListSort; label: string }[] = [
  { value: "newest", label: "Nieuwste eerst" },
  { value: "oldest", label: "Oudste eerst" },
];

/** How many entries show before "Toon nog …". */
const SHOWN = 8;

/**
 * Body of a one-time section: add form, then the month's entries with a total.
 * Rendered once for one-off costs and once for one-off income. `entries`
 * arrive already sorted (the query orders them); the toolbar only picks which
 * order the next render uses.
 */
export function OneTimeSection({
  listId,
  sort,
  month,
  monthLabel,
  entries,
  total,
  addAction,
  updateAction,
  deleteAction,
  quickAdds,
  placeholder,
  idPrefix,
  variant,
  emptyText,
  totalLabel,
  canShare,
}: {
  month: MonthKey;
  monthLabel: string;
  entries: DatedOneTimeEntry[];
  total: number;
  addAction: (prev: FormState, formData: FormData) => Promise<FormState>;
  updateAction: (prev: FormState, formData: FormData) => Promise<FormState>;
  deleteAction: (formData: FormData) => Promise<string | null>;
  quickAdds: QuickAddSet;
  placeholder: string;
  idPrefix: string;
  variant: "expense" | "income";
  emptyText: string;
  totalLabel: string;
  canShare?: boolean;
  listId: SortableList;
  sort: ListSort;
}) {
  const { first, last } = monthBounds(month);
  const row = (e: DatedOneTimeEntry) => (
    <OneTimeRow
      key={e.id}
      entry={e}
      addAction={addAction}
      updateAction={updateAction}
      deleteAction={deleteAction}
      variant={variant}
      dates={{ min: first, max: last }}
      canShare={canShare}
    />
  );

  return (
    // One card per section: the form on top, the list under a line (fewer
    // boxes than a card each).
    <Card className="overflow-hidden">
      <div className="p-6">
          <OneTimeForm
            dates={{ default: defaultDayFor(month), min: first, max: last }}
            action={addAction}
            quickAdds={quickAdds}
            placeholder={placeholder}
            idPrefix={idPrefix}
            kind={variant}
            canShare={canShare}
          />
      </div>

      <div className="border-t border-border">
          {entries.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">
              {emptyText} in {monthLabel}. Typ ze hierboven, of{" "}
              <Link href="/inlezen" className="text-primary underline underline-offset-4">
                lees de export van je bank in
              </Link>
              .
            </p>
          ) : (
            <>
              {entries.length > 1 ? (
                <SortBar listId={listId} sort={sort} count={entries.length} />
              ) : null}
              <AnimatedList key={month} className="divide-y divide-border">
                {entries.slice(0, SHOWN).map(row)}
                {entries.length > SHOWN ? (
                  <li>
                    <ShowMore count={entries.length - SHOWN} className="px-4">
                      <ul className="divide-y divide-border border-t border-border">
                        {entries.slice(SHOWN).map(row)}
                      </ul>
                    </ShowMore>
                  </li>
                ) : null}
                <li className="flex items-center justify-between bg-muted px-4 py-3">
                  <p className="font-medium">{totalLabel}</p>
                  <p
                    className={cn(
                      "tabular-nums font-semibold",
                      variant === "income" && "text-[var(--color-positive)]",
                    )}
                  >
                    {variant === "income" ? "+ " : ""}
                    {formatEUR(total)}
                  </p>
                </li>
              </AnimatedList>
            </>
          )}
      </div>
    </Card>
  );
}

/** Entry count plus a two-way order choice; each option is a plain form post. */
function SortBar({
  listId,
  sort,
  count,
}: {
  listId: SortableList;
  sort: ListSort;
  count: number;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
      <p className="text-xs text-muted-foreground">{count} posten</p>
      <div role="group" aria-label="Volgorde" className="flex gap-1">
        {ORDERS.map((o) => (
          <form key={o.value} action={setListSort}>
            <input type="hidden" name="list" value={listId} />
            <input type="hidden" name="order" value={o.value} />
            <Button
              type="submit"
              size="sm"
              variant={sort === o.value ? "outline" : "ghost"}
              aria-pressed={sort === o.value}
              className="h-7 px-2 text-xs pointer-coarse:h-11 pointer-coarse:px-3"
            >
              {o.label}
            </Button>
          </form>
        ))}
      </div>
    </div>
  );
}
