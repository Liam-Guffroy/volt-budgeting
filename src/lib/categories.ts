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
