import { eq, sql } from "drizzle-orm";
import { X } from "lucide-react";
import { db } from "@/db";
import { budgets, categories, categoryLinks, expenses, oneTimeExpenses } from "@/db/schema";
import { Card } from "@/components/ui/card";
import { quickAddKey } from "@/lib/quick-adds";
import { requireUser } from "@/lib/session";
import { unlinkCategory } from "../actions";
import { AppHeader } from "../app-header";
import { FoldCard } from "../fold-card";
import { DraggableName } from "./drag";
import { AddToCategory, CategoryLinker, CategoryTitle, NewCategory } from "./forms";

export const metadata = { title: "Categorieën — Volt" };

/**
 * Which cost names belong together. A budget for "Boodschappen" then also
 * counts "Lidl" and "Colruyt", and the statistics show them as one category.
 * Names without a category count as themselves, as they always did.
 */
export default async function CategoriesPage() {
  const userId = await requireUser();

  const [links, budgetRows, ownCategories, costNames, recurringNames] = await Promise.all([
    db.select().from(categoryLinks).where(eq(categoryLinks.userId, userId)),
    db.select({ name: budgets.name }).from(budgets).where(eq(budgets.userId, userId)),
    db.select({ name: categories.name }).from(categories).where(eq(categories.userId, userId)),
    db
      .select({ name: oneTimeExpenses.name, count: sql<number>`count(*)::int` })
      .from(oneTimeExpenses)
      .where(eq(oneTimeExpenses.userId, userId))
      .groupBy(oneTimeExpenses.name),
    db.select({ name: expenses.name }).from(expenses).where(eq(expenses.userId, userId)),
  ]);

  // Every name the account uses, by key: the spelling used most, and how often.
  const names = new Map<string, { label: string; count: number; best: number }>();
  const see = (name: string, count: number) => {
    const key = quickAddKey(name);
    const n = names.get(key) ?? { label: name.trim(), count: 0, best: 0 };
    n.count += count;
    if (count > n.best) Object.assign(n, { label: name.trim(), best: count });
    names.set(key, n);
  };
  for (const r of costNames) see(r.name, r.count);
  for (const r of recurringNames) see(r.name, 0);
  const labelOf = (key: string) => names.get(key)?.label ?? key;

  // Categories: everything something links to, every budget, and the ones
  // made empty.
  const groups = new Map<string, { label: string; budget: boolean; members: string[] }>();
  const group = (label: string) => {
    const key = quickAddKey(label);
    const g = groups.get(key) ?? { label: label.trim(), budget: false, members: [] };
    groups.set(key, g);
    return g;
  };
  for (const c of ownCategories) group(c.name);
  for (const b of budgetRows) group(b.name).budget = true;
  for (const l of links) group(l.category).members.push(l.key);

  const linked = new Set(links.map((l) => l.key));
  const loose = [...names.entries()]
    .filter(([key]) => !linked.has(key) && !groups.has(key))
    .sort((a, b) => b[1].count - a[1].count)
    .map(([, n]) => n.label);
  const categoryNames = [...groups.values()].map((g) => g.label);
  const allNames = [...names.values()].map((n) => n.label);

  return (
    <div className="page mx-auto max-w-5xl px-4 py-8">
      <AppHeader active="categorieen" />

      <p className="mb-6 max-w-prose text-sm text-muted-foreground">
        Zet namen die bij elkaar horen in één categorie: sleep een naam naar een categorie, of
        gebruik het formulier. Een budget voor Boodschappen telt dan ook Lidl en Colruyt mee, en de
        statistieken tonen ze samen.
      </p>

      <div className="space-y-8">
        <FoldCard id="categorie-koppelen" title="Naam koppelen">
          <CategoryLinker
            names={allNames}
            categories={categoryNames}
            loose={loose}
            anyLinked={links.length > 0}
          />
        </FoldCard>

        <section className="space-y-3">
          <h2 className="font-display text-lg font-bold">Je categorieën</h2>
          <NewCategory />
          {groups.size === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nog geen categorieën. Maak er hierboven een, koppel een naam, of maak een budget op de
              planner.
            </p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[...groups.entries()]
                .sort((a, b) => a[1].label.localeCompare(b[1].label, "nl-BE"))
                .map(([key, g]) => (
                  <li key={key}>
                    {/* A place to drop a dragged name. */}
                    <Card data-drop-target data-category={g.label} className="h-full p-5">
                      <CategoryTitle
                        label={g.label}
                        budget={g.budget}
                        summary={`${
                          g.members.length === 0
                            ? g.budget
                              ? "Alleen zichzelf"
                              : "Nog leeg: sleep er een naam in"
                            : `+ ${g.members.length} ${g.members.length === 1 ? "naam" : "namen"}`
                        }${g.budget ? ", met budget" : ""}`}
                      />

                      {g.members.length > 0 ? (
                        <ul className="mt-4 flex flex-wrap gap-2">
                          {g.members.map((m) => (
                            <li key={m}>
                              <DraggableName name={labelOf(m)} from={g.label}>
                                <form
                                  action={unlinkCategory}
                                  className="flex h-9 items-center pointer-coarse:h-11 gap-1 rounded-full bg-muted pl-3.5 pr-1 text-sm"
                                >
                                  <input type="hidden" name="key" value={m} />
                                  {labelOf(m)}
                                  <button
                                    data-no-drag
                                    type="submit"
                                    aria-label={`${labelOf(m)} uit ${g.label} halen`}
                                    className="hit press flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                                  >
                                    <X className="size-3.5" aria-hidden />
                                  </button>
                                </form>
                              </DraggableName>
                            </li>
                          ))}
                        </ul>
                      ) : null}

                      <AddToCategory category={g.label} names={loose} />
                    </Card>
                  </li>
                ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
