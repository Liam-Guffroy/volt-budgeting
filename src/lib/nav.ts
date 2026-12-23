/** The pages and the ways to show them on a wide screen: shared by the header, the sidebar and Ctrl+K. */

export const PAGES = [
  { key: "planner", href: "/", label: "Planner" },
  { key: "statistieken", href: "/statistieken", label: "Statistieken" },
  { key: "agenda", href: "/agenda", label: "Agenda" },
  { key: "jaar", href: "/jaar", label: "Jaar" },
  { key: "zoeken", href: "/zoeken", label: "Zoeken" },
  { key: "samen", href: "/samen", label: "Samen" },
  // Less used: in the account menu (desktop) and the drawer (phones), not
  // in the page tabs.
  { key: "beleggen", href: "/beleggen", label: "Beleggen", menu: true },
  { key: "vermogen", href: "/vermogen", label: "Vermogen", menu: true },
  { key: "categorieen", href: "/categorieen", label: "Categorieën", menu: true },
  { key: "inlezen", href: "/inlezen", label: "Bank inlezen", menu: true },
  { key: "gegevens", href: "/gegevens", label: "Gegevens", menu: true },
  { key: "account", href: "/account", label: "Account", menu: true },
  // A card on the account page; on a phone the drawer goes straight to it.
  { key: "beheer", href: "/account#beheer", label: "Beheer", menu: true },
] as const;

export type PageKey = (typeof PAGES)[number]["key"];

/** The sidebar's links, in groups that belong together. Account sits at its foot. */
export const SIDE_GROUPS: PageKey[][] = [
  ["planner", "statistieken", "agenda", "jaar", "zoeken", "samen"],
  ["beleggen", "vermogen"],
  ["categorieen", "inlezen", "gegevens"],
];

/**
 * The menu from `lg` up. Alt+M steps through them in this order. `skin` is how
 * it looks (globals.css), `peek` what it shows besides the pages.
 */
export const NAV_LOOKS = [
  { key: "boven", label: "Bovenaan", skin: null, peek: null },
  { key: "paneel", label: "Vast paneel", skin: "paneel", peek: null },
  { key: "donker", label: "Donker en zwevend", skin: "donker", peek: null },
  { key: "smal", label: "Smal, opent als je erover gaat", skin: "smal", peek: null },
  { key: "tabs", label: "Groene tabs", skin: "tabs", peek: null },
  { key: "saldo", label: "Met je saldo", skin: "open", peek: "saldo" },
  { key: "maand", label: "Met een kalender", skin: "paneel", peek: "maand" },
  { key: "tegels", label: "Tegels", skin: "tegels", peek: null },
  { key: "namen", label: "Iconen met naam", skin: "namen", peek: null },
  { key: "groen-saldo", label: "Groene tabs met je saldo", skin: "tabs", peek: "saldo" },
  { key: "donker-maand", label: "Donker met een kalender", skin: "donker", peek: "maand" },
  { key: "budget", label: "Met je budgetten", skin: "paneel", peek: "budget" },
  { key: "snel", label: "Met snel toevoegen", skin: "paneel", peek: "snel" },
] as const;
export type NavLook = (typeof NAV_LOOKS)[number]["key"];

/** Everything about one look. */
export const navLook = (key: NavLook) => NAV_LOOKS.find((l) => l.key === key)!;

export const NAV_COOKIE = "volt_menu";

/** Anything unknown is the menu at the top. */
export const toNavLook = (value: string | undefined): NavLook =>
  NAV_LOOKS.find((l) => l.key === value)?.key ?? "boven";

/** The look `step` places further, round and round. */
export function nextLook(now: NavLook, step: number): NavLook {
  const n = NAV_LOOKS.length;
  return NAV_LOOKS[(NAV_LOOKS.findIndex((l) => l.key === now) + step + n) % n].key;
}
