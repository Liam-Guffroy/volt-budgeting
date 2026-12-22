import { Download, Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatEUR } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { AppHeader } from "../app-header";
import { Results } from "./results";
import {
  ENTRY_KINDS,
  PAGE_SIZE,
  searchEntries,
  searchTotals,
  toEntryKind,
  type EntryKind,
} from "./search";

export const metadata = { title: "Zoeken — Volt" };

const KIND_LABELS: Record<EntryKind, string> = {
  alle: "Kosten en inkomsten",
  kosten: "Alleen kosten",
  inkomsten: "Alleen inkomsten",
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; soort?: string }>;
}) {
  const userId = await requireUser();
  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 120);
  const kind = toEntryKind(params.soort);

  const [entries, totals] = await Promise.all([
    searchEntries(userId, q, kind, { limit: PAGE_SIZE }),
    searchTotals(userId, q, kind),
  ]);

  const exportQuery = new URLSearchParams({ soort: "eenmalig", type: kind });
  if (q) exportQuery.set("q", q);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <AppHeader active="zoeken" />

      <div className="space-y-6">
        <Card className="p-6">
          <form
            action="/zoeken"
            className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end"
          >
            <div className="space-y-2">
              <Label htmlFor="q">Zoek op naam of notitie</Label>
              <Input
                id="q"
                name="q"
                type="search"
                defaultValue={q}
                placeholder="bv. Boodschappen"
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="soort">Soort</Label>
              <select
                id="soort"
                name="soort"
                defaultValue={kind}
                className="h-11 w-full rounded-2xl border border-transparent bg-muted px-4 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {ENTRY_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit">
              <Search />
              Zoeken
            </Button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">
                {totals.count.toLocaleString("nl-BE")} {totals.count === 1 ? "post" : "posten"}
              </span>
              {totals.costs.count > 0 ? `, kosten ${formatEUR(totals.costs.sum)}` : ""}
              {totals.incomes.count > 0 ? `, inkomsten ${formatEUR(totals.incomes.sum)}` : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              {/* Plain links, not <Link>: these download a file. */}
              <a
                href={`/export?${exportQuery}`}
                className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
              >
                <Download />
                Deze lijst (CSV)
              </a>
              <a
                href="/export?soort=vast"
                className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
              >
                <Download />
                Vaste kosten (CSV)
              </a>
            </div>
          </div>
        </Card>

        {totals.count === 0 ? (
          <Card className="p-6">
            <p className="text-sm text-muted-foreground">
              {q
                ? `Geen eenmalige posten gevonden voor “${q}”.`
                : "Nog geen eenmalige kosten of inkomsten ingevoerd."}
            </p>
          </Card>
        ) : (
          // A new search (or a changed list) starts again from the first page.
          <Results
            key={`${kind}|${q}|${totals.count}`}
            first={entries}
            total={totals.count}
            query={q}
            kind={kind}
          />
        )}
      </div>
    </div>
  );
}
