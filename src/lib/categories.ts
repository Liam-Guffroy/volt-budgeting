import { quickAddKey } from "./quick-adds";

/**
 * Categories: a cost name can belong to a category ("Lidl" → "Boodschappen"),
 * stored per account in category_links. Names without a link are their own
 * category, exactly as before categories existed. Pure functions here; the
 * database side is lib/category-links.ts.
 */

/** Cost name key (quickAddKey) → category as shown. */
export type CategoryLinks = ReadonlyMap<string, string>;

export const NO_LINKS: CategoryLinks = new Map();

/** The category a cost name counts under: its link, or the name itself. */
export function categoryOf(name: string, links: CategoryLinks = NO_LINKS): string {
  return links.get(quickAddKey(name)) ?? name.trim();
}

/** The same entries, renamed to their categories (for grouping and budgets). */
export function inCategories<T extends { name: string }>(
  entries: T[],
  links: CategoryLinks = NO_LINKS,
): T[] {
  if (links.size === 0) return entries;
  return entries.map((e) => ({ ...e, name: categoryOf(e.name, links) }));
}

/** One name inside a category, for the category's breakdown. */
export type CategoryPart = { name: string; total: number; count: number };

/**
 * Per category (keyed by quickAddKey of the category), the names it is made
 * of, largest first: "Boodschappen" → Lidl € 120, Boodschappen € 90, … Only
 * categories that hold more than their own name are included, since a
 * breakdown of one line saying the same thing is noise.
 */
export function categoryParts(
  entries: { name: string; amount: number }[],
  links: CategoryLinks = NO_LINKS,
): Map<string, CategoryPart[]> {
  const byCategory = new Map<string, Map<string, CategoryPart>>();
  for (const e of entries) {
    const catKey = quickAddKey(categoryOf(e.name, links));
    const nameKey = quickAddKey(e.name);
    const names = byCategory.get(catKey) ?? new Map<string, CategoryPart>();
    const part = names.get(nameKey) ?? { name: e.name.trim(), total: 0, count: 0 };
    part.total += e.amount;
    part.count += 1;
    names.set(nameKey, part);
    byCategory.set(catKey, names);
  }

  const out = new Map<string, CategoryPart[]>();
  for (const [catKey, names] of byCategory) {
    const onlyItself = names.size === 1 && names.has(catKey);
    if (onlyItself) continue;
    out.set(
      catKey,
      [...names.values()].sort((a, b) => b.total - a.total),
    );
  }
  return out;
}
