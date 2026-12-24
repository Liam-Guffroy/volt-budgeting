/** The pages, shared by the header, the sidebar, the phone's drawer and Ctrl+K. */

export const PAGES = [
  { key: "vandaag", href: "/", label: "Vandaag" },
  { key: "statistieken", href: "/statistieken", label: "Statistieken" },
  { key: "agenda", href: "/agenda", label: "Agenda" },
  { key: "taken", href: "/taken", label: "Taken" },
  { key: "verjaardagen", href: "/verjaardagen", label: "Verjaardagen" },
  { key: "planner", href: "/planner", label: "Planner" },
  { key: "jaar", href: "/jaar", label: "Jaar" },
  { key: "zoeken", href: "/zoeken", label: "Zoeken" },
  { key: "samen", href: "/samen", label: "Samen" },
  { key: "beleggen", href: "/beleggen", label: "Beleggen" },
  { key: "vermogen", href: "/vermogen", label: "Vermogen" },
  { key: "categorieen", href: "/categorieen", label: "Categorieën" },
  { key: "inlezen", href: "/inlezen", label: "Bank inlezen" },
  { key: "gegevens", href: "/gegevens", label: "Gegevens" },
  { key: "account", href: "/account", label: "Account" },
  // A card on the account page; on a phone the drawer goes straight to it.
  { key: "beheer", href: "/account#beheer", label: "Beheer" },
] as const;

export type PageKey = (typeof PAGES)[number]["key"];

/** "1" while the sidebar is folded to its icons; per browser. */
export const FOLD_COOKIE = "volt_menu_dicht";

/** The sidebar's links, in groups that belong together. Account sits at its foot. */
export const SIDE_GROUPS: PageKey[][] = [
  ["vandaag", "agenda", "taken", "verjaardagen"],
  ["planner", "statistieken", "jaar", "zoeken", "samen"],
  ["beleggen", "vermogen"],
  ["categorieen", "inlezen", "gegevens"],
];
