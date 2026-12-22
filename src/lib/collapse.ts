/**
 * Which sections and cards are folded, remembered in a cookie.
 *
 * A cookie rather than localStorage because the server can read it: a section
 * you folded renders folded from the first byte, instead of flashing open and
 * snapping shut after hydration (very visible on a 30-row list).
 *
 * The cookie lists the ids that are not in their usual state: folded for most,
 * open for the few cards that start folded. Joined by "." since every
 * character is cookie-safe, so the value never needs URL-encoding.
 */

export const COLLAPSE_COOKIE = "vlot_collapsed";

/** The planner's sections. Other pages' cards have an id like "jaar-maanden". */
export type SectionId =
  | "eenmalige-kosten"
  | "budgetten"
  | "eenmalige-inkomsten"
  | "terugkerende-kosten"
  | "inkomen"
  | "reservering"
  | "komende";

/** Parse the cookie value, ignoring anything that can't be an id. */
export function parseCollapsed(raw: string | undefined): Set<string> {
  const ids = (raw ?? "").split(".").filter((id) => /^[a-z][a-z-]{2,39}$/.test(id));
  return new Set(ids.slice(0, 80));
}

export function serializeCollapsed(ids: Iterable<string>): string {
  return [...ids].join(".");
}
