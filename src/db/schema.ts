import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { FREQUENCY_KEYS } from "../lib/budget";
import { QUICK_ADD_KINDS } from "../lib/quick-adds";
import type { SplitPart } from "../lib/wealth-rules";

export const frequencyEnum = pgEnum("frequency", FREQUENCY_KEYS);
export const quickAddKindEnum = pgEnum("quick_add_kind", QUICK_ADD_KINDS);

// Accounts. Login is by password only (no email) — the password itself
// identifies the person, so each account's password must be unique. `name` is
// just a human label for managing/greeting the account, never typed at login.
// Passwords are stored as a scrypt hash (see src/lib/password.ts), never
// plaintext. Users are created out-of-band (npm run user:create); no signup.
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  // Logins from before this moment no longer count (password changed since).
  sessionsFrom: timestamp("sessions_from"),
  // Optional: the household this account shares a combined view with.
  householdId: integer("household_id").references(() => households.id, {
    onDelete: "set null",
  }),
  // May use the /beheer page: create and delete accounts, manage households.
  // Granted out-of-band (npm run user:admin), never from the app itself.
  isAdmin: boolean("is_admin").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// A household groups accounts that want a combined monthly overview next to
// their own (the /samen page). Members only ever see each other's totals —
// income, cost totals and totals per category — never individual entries.
// Linked out-of-band, like accounts: npm run household.
export const households = pgTable("households", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Recurring costs, owned by one user. Every query is scoped by userId so
// accounts never see each other's data.
export const expenses = pgTable("expenses", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  frequency: frequencyEnum("frequency").notNull(),
  position: integer("position").notNull().default(0),
  // Optional: when a non-monthly bill is next due. A date in the past simply
  // means that one was paid — lib/reserve.ts rolls it forward by the frequency.
  // For weekly ones: a day it goes off, to count on from.
  nextDue: date("next_due", { mode: "string" }),
  // Optional: the day of the month a monthly one goes off (31 = last day).
  payDay: integer("pay_day"),
  // Paid for the whole household: split evenly on /samen, from this month on.
  shared: boolean("shared").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Fixed monthly incomes, e.g. a salary and child benefit, each with the day of
// the month it comes in (31 = last day). lib/incomes.ts keeps their sum in
// settings.monthly_income, which everything else calculates with.
export const fixedIncomes = pgTable("fixed_incomes", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  payDay: integer("pay_day"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// One-off costs on a specific day, e.g. a new washing machine on 3 March.
// Unlike `expenses` these don't recur, so they only affect their own month —
// which is what makes browsing past months meaningful. `month` is always
// `entryDate`'s "YYYY-MM" (set together on insert) and is what lists query by.
export const oneTimeExpenses = pgTable(
  "one_time_expenses",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    entryDate: date("entry_date", { mode: "string" }).notNull(),
    name: text("name").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    // Optional: what it was exactly.
    note: text("note"),
    // Paid for the whole household: split evenly on /samen.
    shared: boolean("shared").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  // Search pages through an account's entries by date, newest first.
  (t) => [index("one_time_expenses_user_date_idx").on(t.userId, t.entryDate, t.id)],
);

// One-off income on a specific day, e.g. holiday pay in June or a refund. The
// mirror image of `oneTimeExpenses`: it only lifts its own month, on top of the
// regular monthly income in `settings`. Same month/entryDate pairing.
export const oneTimeIncomes = pgTable(
  "one_time_incomes",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    entryDate: date("entry_date", { mode: "string" }).notNull(),
    name: text("name").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    // Optional: what it was exactly.
    note: text("note"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  // Search pages through an account's entries by date, newest first.
  (t) => [index("one_time_incomes_user_date_idx").on(t.userId, t.entryDate, t.id)],
);

// An account's own quick-add buttons, shown after the built-ins in
// src/lib/quick-adds.ts. `frequency` is only set for kind = "recurring".
export const quickAdds = pgTable("quick_adds", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  kind: quickAddKindEnum("kind").notNull(),
  name: text("name").notNull(),
  frequency: frequencyEnum("frequency"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Built-in quick-add buttons an account has hidden. Deleting the row brings the
// button back. Unique per account/category/name, so hiding twice is a no-op.
//
// A unique *index*, not a unique constraint: drizzle-kit introspects
// constraint columns with an unordered query, reads them back in a different
// order than declared, and then `db:push` wants to drop and re-add the
// constraint — offering to TRUNCATE the table. Index columns are introspected
// in order, so pushes stay clean.
export const hiddenQuickAdds = pgTable(
  "hidden_quick_adds",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: quickAddKindEnum("kind").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("hidden_quick_adds_user_kind_name").on(t.userId, t.kind, t.name),
  ],
);

// A monthly budget for one category of one-time costs, e.g. € 400 for
// "Boodschappen". `key` is the name normalised the same way quick-adds and the
// statistics group names (trimmed, lower-cased), and is what entries are
// matched on; `name` keeps the spelling the user typed. One budget per key.
export const budgets = pgTable(
  "budgets",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    key: text("key").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("budgets_user_key").on(t.userId, t.key)],
);

// Which category a cost name belongs to, e.g. "Lidl" → "Boodschappen".
// `key` is the cost name normalised like budgets.key (trimmed, lower-cased);
// `category` is the category as shown. Names without a row are their own
// category, as before. Budgets and statistics group by category
// (lib/categories.ts), so a budget for "Boodschappen" also counts "Lidl".
export const categoryLinks = pgTable(
  "category_links",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    category: text("category").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("category_links_user_key").on(t.userId, t.key)],
);

/** A recurring cost as it was when a month was frozen. */
export interface SnapshotExpense {
  name: string;
  amount: number;
  frequency: (typeof FREQUENCY_KEYS)[number];
  /** Shared with the household that month. */
  shared?: boolean;
}

// A finished month's income and recurring costs, frozen so that later changes
// (a raise, a rent increase) don't rewrite the past. Written once per account
// and month by lib/history.ts; one-time entries are per day already and need
// no freezing.
export const monthSnapshots = pgTable(
  "month_snapshots",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    income: numeric("income", { precision: 12, scale: 2 }).notNull(),
    expenses: jsonb("expenses").$type<SnapshotExpense[]>().notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("month_snapshots_user_month").on(t.userId, t.month)],
);

// One settings row per user, keyed by userId, holding the monthly take-home income.
export const settings = pgTable("settings", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  monthlyIncome: numeric("monthly_income", { precision: 12, scale: 2 })
    .notNull()
    .default("0"),
  // What the user says is actually set aside for non-monthly bills, to compare
  // against what should be there by now.
  reserveBalance: numeric("reserve_balance", { precision: 12, scale: 2 })
    .notNull()
    .default("0"),
  // Order and visibility of the planner's sections ({ order, hidden });
  // null = the default. Always read through parseLayout in lib/planner-layout.ts.
  plannerLayout: jsonb("planner_layout"),
});

/**
 * Browsers and phones that asked for reminders, per account. `endpoint` is the
 * address the browser maker gave that device; the two keys encrypt what's sent
 * so only the device can read it (lib/push.ts).
 */
export const pushDevices = pgTable("push_devices", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  label: text("label").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/** What to be reminded of, and what was already said (lib/reminders.ts). */
export const reminderSettings = pgTable("reminder_settings", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  daysBefore: integer("days_before").notNull().default(1),
  minAmount: numeric("min_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  incomes: boolean("incomes").notNull().default(false),
  belowZero: boolean("below_zero").notNull().default(true),
  remindedThrough: date("reminded_through", { mode: "string" }),
  warnedFor: date("warned_for", { mode: "string" }),
  sentOn: date("sent_on", { mode: "string" }),
  /** Sunday evening's summary of the week. */
  weekly: boolean("weekly").notNull().default(true),
  weeklySentOn: date("weekly_sent_on", { mode: "string" }),
  /** In the morning: today's appointments, tasks and birthdays. */
  plans: boolean("plans").notNull().default(true),
});

/** The secret link other calendar apps follow the agenda with. */
export const calendarFeeds = pgTable("calendar_feeds", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  /** Whether the amounts are in it, or only the names. */
  amounts: boolean("amounts").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/** The key Claude's connector signs in with. Only its hash is kept. */
export const connectorKeys = pgTable("connector_keys", {
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  keyHash: text("key_hash").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at"),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Expense = typeof expenses.$inferSelect;
export type NewExpense = typeof expenses.$inferInsert;
export type OneTimeExpenseRow = typeof oneTimeExpenses.$inferSelect;

/**
 * Categories made on their own, before anything is in them. A category also
 * exists when a name links to it or a budget has its name; this table is only
 * for the empty ones (and keeps them when the last name leaves).
 */
export const categories = pgTable(
  "categories",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    key: text("key").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("categories_user_key").on(t.userId, t.key)],
);

/**
 * Transactions imported from a broker's export (BUX, see lib/bux.ts), for the
 * /beleggen overview. `rowKey` makes a re-import of an overlapping export add
 * only the new rows.
 */
export const investmentRows = pgTable(
  "investment_rows",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rowKey: text("row_key").notNull(),
    occurredAt: text("occurred_at").notNull(),
    category: text("category").notNull(),
    type: text("type").notNull(),
    transfer: text("transfer").notNull(),
    amount: numeric("amount", { precision: 14, scale: 4 }).notNull(),
    currency: text("currency").notNull(),
    cashBalance: numeric("cash_balance", { precision: 14, scale: 4 }),
    assetId: text("asset_id"),
    assetName: text("asset_name"),
    quantity: numeric("quantity", { precision: 20, scale: 8 }),
    price: numeric("price", { precision: 20, scale: 8 }),
    assetCurrency: text("asset_currency"),
    profitLoss: numeric("profit_loss", { precision: 14, scale: 4 }),
    description: text("description"),
    importedAt: timestamp("imported_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("investment_rows_user_key").on(t.userId, t.rowKey)],
);

/**
 * Which Yahoo Finance symbol prices a share on /beleggen (lib/quotes.ts).
 * Found automatically from the ISIN; `manual` when set by hand. A null symbol
 * means nothing was found (tried again after a day).
 */
export const assetSymbols = pgTable(
  "asset_symbols",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    assetId: text("asset_id").notNull(),
    symbol: text("symbol"),
    manual: boolean("manual").notNull().default(false),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("asset_symbols_user_asset").on(t.userId, t.assetId)],
);

/**
 * What someone owns or owes besides BUX, for /vermogen: a savings account, a
 * house, a loan. `kind` is a key of WEALTH_KINDS in lib/wealth.ts.
 */
export const wealthAccounts = pgTable("wealth_accounts", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  // Set on the one account that follows the budget: from after `linkedFrom`
  // one-time entries count on it, and fixed incomes and costs on their own day,
  // booked up to `bookedThrough`. `incomeDay`/`costsDay` are the fallback for
  // ones without a day (null = the 1st).
  linkedFrom: date("linked_from", { mode: "string" }),
  incomeDay: integer("income_day"),
  costsDay: integer("costs_day"),
  bookedThrough: date("booked_through", { mode: "string" }),
  // Percent it gains or loses a year by itself, e.g. -15 for a motorcycle.
  yearlyChange: numeric("yearly_change", { precision: 5, scale: 2 }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/**
 * Something being saved for, on /vermogen. With an account its balance counts
 * (shared between goals on the same one, soonest first); without, `saved` is
 * kept by hand.
 */
export const savingsGoals = pgTable("savings_goals", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  target: numeric("target", { precision: 12, scale: 2 }).notNull(),
  byDay: date("by_day", { mode: "string" }),
  accountId: integer("account_id").references(() => wealthAccounts.id, { onDelete: "set null" }),
  saved: numeric("saved", { precision: 12, scale: 2 }).notNull().default("0"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/**
 * Lines of a bank export already dealt with (added or skipped), so reading an
 * overlapping export again only offers the new ones. Only a fingerprint is
 * kept, not the line.
 */
export const bankRows = pgTable(
  "bank_rows",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rowKey: text("row_key").notNull(),
  },
  (t) => [uniqueIndex("bank_rows_user_key").on(t.userId, t.rowKey)],
);

/** Money paid between two members of a household to even out shared costs. */
export const settlements = pgTable("settlements", {
  id: serial("id").primaryKey(),
  fromUserId: integer("from_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  toUserId: integer("to_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  day: date("day", { mode: "string" }).notNull(),
});

/**
 * Money that moves by itself every so often, e.g. pension saving on the 1st.
 * With `expenseId` the amount and frequency are those of that fixed cost. It
 * goes to an account or, with `toBux`, to BUX, where `split` says how much
 * buys what. No `fromAccountId` = from somewhere that isn't tracked.
 */
export const wealthRules = pgTable("wealth_rules", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  expenseId: integer("expense_id").references(() => expenses.id, { onDelete: "cascade" }),
  fromAccountId: integer("from_account_id").references(() => wealthAccounts.id, {
    onDelete: "set null",
  }),
  toAccountId: integer("to_account_id").references(() => wealthAccounts.id, {
    onDelete: "cascade",
  }),
  toBux: boolean("to_bux").notNull().default(false),
  split: jsonb("split").$type<SplitPart[]>(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  frequency: frequencyEnum("frequency").notNull(),
  startDay: date("start_day", { mode: "string" }).notNull(),
  bookedThrough: date("booked_through", { mode: "string" }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/**
 * Movements that happened by themselves (lib/wealth-book.ts writes them).
 * `source` is what made it: "rule:4", "income:2" or "expense:12". Stopping a
 * rule keeps what it already did.
 */
export const wealthMovements = pgTable(
  "wealth_movements",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ruleId: integer("rule_id").references(() => wealthRules.id, { onDelete: "set null" }),
    source: text("source").notNull(),
    name: text("name").notNull(),
    fromAccountId: integer("from_account_id").references(() => wealthAccounts.id, {
      onDelete: "set null",
    }),
    toAccountId: integer("to_account_id").references(() => wealthAccounts.id, {
      onDelete: "set null",
    }),
    toBux: boolean("to_bux").notNull().default(false),
    split: jsonb("split").$type<SplitPart[]>(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    day: date("day", { mode: "string" }).notNull(),
  },
  (t) => [uniqueIndex("wealth_movements_user_source_day").on(t.userId, t.source, t.day)],
);

/**
 * What was on such an account on a day, one per day; it holds until the next
 * one. A debt is stored as a positive amount still owed.
 */
export const wealthBalances = pgTable(
  "wealth_balances",
  {
    id: serial("id").primaryKey(),
    accountId: integer("account_id")
      .notNull()
      .references(() => wealthAccounts.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    // When it was filled in: a cost entered later that same day isn't in it yet.
    savedAt: timestamp("saved_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("wealth_balances_account_day").on(t.accountId, t.day)],
);

/**
 * Things to do. `dueDay` is the next day a repeating one is for, counted on
 * from `anchorDay` so the 31st doesn't become the 28th for good. Ticking off
 * one with a price books that as a one-time cost.
 */
export const tasks = pgTable(
  "tasks",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    note: text("note"),
    dueDay: date("due_day", { mode: "string" }),
    anchorDay: date("anchor_day", { mode: "string" }),
    /** A key of REPEATS in lib/plans.ts; empty for once. */
    repeat: text("repeat"),
    amount: numeric("amount", { precision: 12, scale: 2 }),
    /** When it was last ticked off; a repeating one stays open after that. */
    doneOn: date("done_on", { mode: "string" }),
    /** The day it was for then, to undo a repeating one. */
    doneDue: date("done_due", { mode: "string" }),
    /** The cost that ticking it off booked. */
    expenseId: integer("expense_id").references(() => oneTimeExpenses.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("tasks_user_idx").on(t.userId)],
);

/** Appointments, with or without a time ("14:00", Belgian). */
export const appointments = pgTable(
  "appointments",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    time: text("time"),
    endTime: text("end_time"),
    place: text("place"),
    note: text("note"),
    repeat: text("repeat"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("appointments_user_day_idx").on(t.userId, t.day)],
);

/** Birthdays; without a year there's no age. */
export const birthdays = pgTable(
  "birthdays",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    month: integer("month").notNull(),
    dayOfMonth: integer("day_of_month").notNull(),
    year: integer("year"),
    /** What a present may cost; expected on the day until it's bought. */
    giftAmount: numeric("gift_amount", { precision: 12, scale: 2 }),
    /** The year of the birthday the last present was bought for. */
    giftYear: integer("gift_year"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("birthdays_user_idx").on(t.userId)],
);

export type TaskRow = typeof tasks.$inferSelect;
export type AppointmentRow = typeof appointments.$inferSelect;
export type BirthdayRow = typeof birthdays.$inferSelect;
