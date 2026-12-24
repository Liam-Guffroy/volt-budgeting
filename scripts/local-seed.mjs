import crypto from "node:crypto";
import { Pool } from "pg";

/**
 * A test account full of made-up data for `npm run local`, once. It refuses to
 * run against anything but the local database that script starts.
 */

const url = new URL(process.env.DATABASE_URL ?? "postgresql://none");
if (process.env.VOLT_LOCAL !== "1" || url.hostname !== "localhost" || url.port !== "5433") {
  console.error("local-seed only runs through: npm run local");
  process.exit(1);
}
/** Only opens the made-up account on this computer. */
const PASSWORD = "volt-test";
const PARTNER_PASSWORD = "volt-partner";

const pool = new Pool({ connectionString: url.href });
if ((await pool.query("select 1 from users where name = 'Test'")).rowCount) {
  await pool.end();
  process.exit(0);
}

const hash = (plain) => {
  const salt = crypto.randomBytes(16);
  return `${salt.toString("hex")}:${crypto.scryptSync(plain, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex")}`;
};
// The same data every time.
let state = 42;
const rnd = () => ((state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296);
const between = (a, b) => Math.round((a + rnd() * (b - a)) * 100) / 100;
const iso = (d) => d.toISOString().slice(0, 10);
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels" }).format(new Date());
const day = (monthsBack, dom) => {
  const [y, m] = today.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - monthsBack, 0)).getUTCDate();
  return iso(new Date(Date.UTC(y, m - 1 - monthsBack, Math.min(dom, last))));
};

const db = await pool.connect();
const insert = async (table, rows) => {
  const out = [];
  for (let i = 0; i < rows.length; i += 200) {
    const part = rows.slice(i, i + 200);
    const cols = Object.keys(part[0]);
    const values = part.flatMap((r) => cols.map((c) => r[c]));
    const marks = part.map((_, k) => `(${cols.map((_, j) => `$${k * cols.length + j + 1}`).join(",")})`);
    const res = await db.query(
      `insert into ${table} (${cols.map((c) => `"${c}"`).join(",")}) values ${marks.join(",")} returning *`,
      values,
    );
    out.push(...res.rows);
  }
  return out;
};

await db.query("begin");
const [home] = await insert("households", [{ name: "Thuis" }]);
const started = new Date(`${day(30, 1)}T09:00:00Z`);
const [me, partner] = await insert("users", [
  { name: "Test", password_hash: hash(PASSWORD), household_id: home.id, is_admin: true, created_at: started },
  { name: "Partner", password_hash: hash(PARTNER_PASSWORD), household_id: home.id, is_admin: false, created_at: started },
]);

const COSTS = [
  ["Huur", 780, "monthly", 1, null],
  ["Elektriciteit en gas", 118, "monthly", 5, null],
  ["Internet", 49.99, "monthly", 12, null],
  ["Telefoon", 15, "monthly", 12, null],
  ["Moto verzekering", 38.5, "monthly", 3, null],
  ["Pensioensparen", 89.5, "monthly", 1, null],
  ["Streaming", 13.99, "monthly", 18, null],
  ["Poetshulp", 32, "biweekly", null, day(0, 4)],
  ["Badminton", 80, "yearly", null, day(-8, 15)],
  ["Brandverzekering", 164, "yearly", null, day(-3, 20)],
  ["Waterfactuur", 74, "quarterly", null, day(-1, 10)],
];
const costs = await insert(
  "expenses",
  COSTS.map(([name, amount, frequency, pay_day, next_due], position) => ({
    user_id: me.id, name, amount, frequency, pay_day, next_due, position, created_at: started,
  })),
);
await insert("fixed_incomes", [
  { user_id: me.id, name: "Loon", amount: 2240, pay_day: 25 },
  { user_id: me.id, name: "Maaltijdcheques", amount: 144, pay_day: 8 },
]);
await insert("settings", [
  { user_id: me.id, monthly_income: 2384, reserve_balance: 140 },
  { user_id: partner.id, monthly_income: 2105, reserve_balance: 0 },
]);
await insert("expenses", [
  { user_id: partner.id, name: "Auto", amount: 210, frequency: "monthly", position: 0 },
  { user_id: partner.id, name: "Telefoon", amount: 20, frequency: "monthly", position: 1 },
]);
await insert(
  "month_snapshots",
  Array.from({ length: 30 }, (_, i) => 30 - i).flatMap((back) => [
    {
      user_id: me.id,
      month: day(back, 1).slice(0, 7),
      income: back > 18 ? 2190 : back > 6 ? 2290 : 2384,
      expenses: JSON.stringify(
        COSTS.map(([name, amount, frequency]) => ({
          name, frequency, amount: Math.round(amount * (1 - back * 0.004) * 100) / 100,
        })),
      ),
    },
    { user_id: partner.id, month: day(back, 1).slice(0, 7), income: 2105, expenses: "[]" },
  ]),
);

const SHOPS = [
  ["Boodschappen", ["Colruyt", "Delhaize", "Lidl", "Bakker"], 7, 6, 95],
  ["Uit eten", ["Frituur", "Pizzeria", "Koffie"], 4, 4, 58],
  ["Vervoer", ["Tanken", "NMBS", "Parking"], 3, 5, 62],
  ["Kleding", ["Kleding"], 0.7, 25, 140],
  ["Gezondheid", ["Apotheek", "Dokter"], 0.8, 8, 55],
  ["Vrije tijd", ["Cinema", "Boeken", "Concert"], 1.6, 9, 70],
  ["Huis", ["Ikea", "Herstelling"], 0.5, 20, 230],
];
await insert("categories", SHOPS.map(([name]) => ({ user_id: me.id, name, key: name.toLowerCase() })));
await insert(
  "category_links",
  SHOPS.flatMap(([category, names]) =>
    names
      .filter((n) => n !== category)
      .map((n) => ({ user_id: me.id, key: n.toLowerCase(), category })),
  ),
);
await insert("budgets", [
  { user_id: me.id, name: "Boodschappen", key: "boodschappen", amount: 380 },
  { user_id: me.id, name: "Uit eten", key: "uit eten", amount: 120 },
  { user_id: me.id, name: "Vervoer", key: "vervoer", amount: 110 },
]);

const spent = [];
const earned = [];
for (let back = 30; back >= 0; back--) {
  for (const [, names, times, low, high] of SHOPS) {
    const count = Math.floor(times + rnd());
    for (let i = 0; i < count; i++) {
      spent.push([me.id, day(back, 1 + Math.floor(rnd() * 28)), names[Math.floor(rnd() * names.length)], between(low, high)]);
    }
  }
  for (let i = 0; i < 6; i++) spent.push([partner.id, day(back, 1 + i * 4), "Boodschappen", between(15, 80)]);
  if (rnd() > 0.45) earned.push([me.id, day(back, 16), "Bijverdienste", between(60, 210)]);
}
for (const back of [6, 18, 30]) earned.push([me.id, day(back, 14), "Vakantiegeld", 1650]);
const entry = ([user_id, entry_date, name, amount]) => ({ user_id, month: entry_date.slice(0, 7), entry_date, name, amount });
await insert("one_time_expenses", spent.filter((r) => r[1] <= today).map(entry));
await insert("one_time_incomes", earned.filter((r) => r[1] <= today).map(entry));

// Investments: the prices are roughly right, the trades are made up.
const ASSETS = [
  ["IE00BK5BQT80", "Vanguard FTSE All-World", "EUR", 105, 1.4, 0.0012, 120],
  ["US0378331005", "Apple", "USD", 175, 3, 0.0035, 40],
  ["US5949181045", "Microsoft", "USD", 400, 3, 0.0035, 40],
];
const trades = [];
let cash = 0;
const row = (when, r) => {
  if (r.transfer.startsWith("CASH")) cash = Math.round((cash + r.amount) * 100) / 100;
  const full = {
    user_id: me.id, occurred_at: when, category: "", type: "", currency: "EUR",
    cash_balance: r.transfer.startsWith("CASH") ? cash : null,
    asset_id: null, asset_name: null, quantity: null, price: null, asset_currency: null, profit_loss: null, description: null,
    ...r,
  };
  trades.push({ ...full, row_key: `seed-${trades.length}` });
};
for (let back = 26; back >= 1; back--) {
  const d = day(back, 21);
  row(`${d} 08:00:00.000`, { category: "deposits", type: "Payment Deposit", transfer: "CASH_CREDIT", amount: 200.5 });
  for (const [asset_id, asset_name, asset_currency, base, step, tob, amount] of ASSETS) {
    const price = base + (26 - back) * step * (0.8 + rnd() * 0.4);
    const quantity = amount / (asset_currency === "USD" ? price / 1.1 : price);
    const asset = { asset_id, asset_name };
    row(`${d} 09:00:00.000`, { ...asset, category: "trades", type: "Buy Trade", transfer: "CASH_DEBIT", amount: -amount, quantity, price, asset_currency });
    row(`${d} 09:00:01.000`, { ...asset, category: "tax", type: "Tob", transfer: "CASH_DEBIT", amount: -Math.max(0.01, Math.round(amount * tob * 100) / 100) });
  }
  if (back % 3 === 0) {
    row(`${day(back, 24)} 10:00:00.000`, { asset_id: "US0378331005", asset_name: "Apple", category: "dividends", type: "Cash Dividend", transfer: "CASH_CREDIT", amount: between(0.2, 1.4) });
  }
}
await insert("investment_rows", trades);
await insert("asset_symbols", [
  { user_id: me.id, asset_id: "IE00BK5BQT80", symbol: "VWCE.DE" },
  { user_id: me.id, asset_id: "US0378331005", symbol: "AAPL" },
  { user_id: me.id, asset_id: "US5949181045", symbol: "MSFT" },
]);

const [current, saving, pension, bike, loan] = await insert("wealth_accounts", [
  ["Zichtrekening", "zicht"], ["Spaarrekening", "spaar"], ["Pensioensparen", "pensioen"], ["Moto", "voertuig"], ["Lening moto", "schuld"],
].map(([name, kind]) => ({ user_id: me.id, name, kind })));
const linkedOn = day(1, 2);
await db.query("update wealth_accounts set linked_from = $1::date, booked_through = $1::date where id = $2", [linkedOn, current.id]);
const balances = [];
for (let back = 24; back >= 1; back--) {
  balances.push([current.id, day(back, 2), between(900, 2100)]);
  balances.push([saving.id, day(back, 2), 3200 + (24 - back) * 185]);
  balances.push([loan.id, day(back, 2), 3600 - (24 - back) * 110]);
  if (back % 12 === 0) balances.push([bike.id, day(back, 2), 5200 - (24 - back) * 45]);
}
balances.push([pension.id, day(12, 2), 1074]);
await insert("wealth_balances", balances.map(([account_id, d, amount]) => ({ account_id, day: d, amount })));
const cost = costs.find((c) => c.name === "Pensioensparen");
await insert("wealth_rules", [
  { user_id: me.id, name: "Pensioensparen", expense_id: cost.id, from_account_id: current.id, to_account_id: pension.id, amount: 89.5, frequency: "monthly", start_day: day(11, 1), booked_through: day(12, 28) },
  { user_id: me.id, name: "Sparen", expense_id: null, from_account_id: current.id, to_account_id: saving.id, amount: 185, frequency: "monthly", start_day: day(0, 2), booked_through: day(1, 28) },
]);
const ahead = (n) => iso(new Date(Date.parse(today) + n * 86400000));
const task = (title, due, more = {}) => ({ user_id: me.id, title, due_day: due, anchor_day: due, repeat: null, amount: null, note: null, ...more });
await insert("tasks", [
  task("Factuur poetshulp nakijken", ahead(-3)),
  task("Ketting smeren", today, { repeat: "monthly" }),
  task("Oma bellen", today),
  task("Nieuwe banden moto", ahead(4), { amount: 180 }),
  task("Kelder opruimen", null, { note: "Eerst de rekken" }),
]);
const visit = (title, d, time, more = {}) => ({ user_id: me.id, title, day: d, time, end_time: null, place: null, repeat: null, ...more });
await insert("appointments", [
  visit("Tandarts", today, "14:00", { end_time: "14:30", place: "Stationsstraat 12" }),
  visit("Badminton", ahead(-7), "20:00", { repeat: "weekly", place: "Sporthal" }),
  visit("Verlof", ahead(5), null),
]);
const born = (name, n, year, gift) => ({ user_id: me.id, name, month: Number(ahead(n).slice(5, 7)), day_of_month: Number(ahead(n).slice(8)), year, gift_amount: gift });
await insert("birthdays", [born("Sofie", 0, 1996, null), born("Mama", 12, 1968, 50), born("Jonas", 90, null, null)]);
await db.query("commit");
db.release();
await pool.end();
console.log(`Test account ready: log in with "${PASSWORD}" (partner: "${PARTNER_PASSWORD}").`);
