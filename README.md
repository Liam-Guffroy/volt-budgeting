# Volt — persoonlijke budgetplanner

Vul je maandelijks netto-inkomen en je terugkerende kosten in (op om het even
welke frequentie). Volt toont wat je elke maand overhoudt en hoeveel je opzij
moet zetten voor de niet-maandelijkse rekeningen.

Built on a small Next.js + Drizzle + Postgres slice: password-only login →
server action → Postgres. Multiple accounts, each with its own private budget;
no public signup (you provision accounts from the CLI).

## Stack

- **Next.js 15** (App Router, server actions, React 19)
- **Drizzle ORM** over **Postgres** via the portable `node-postgres` driver
- **Zod** for input validation
- **Tailwind v4** + small shadcn-style components

## The one knob that matters: `DATABASE_URL`

The whole app talks to Postgres through Drizzle, so the database is a connection
string, not a commitment. Swap the value, change nothing else:

| Provider | What to paste |
|---|---|
| **Neon** | the **pooled** connection string (host ends in `-pooler`) |
| **Supabase** | Project Settings → Database → Connection string → **Session pooler** |
| **Local** | `postgresql://postgres:postgres@localhost:5432/postgres` |

## Setup

```bash
npm install
cp .env.example .env            # fill in DATABASE_URL and APP_SECRET
openssl rand -base64 32         # paste the output as APP_SECRET
npm run db:push                 # create the tables in your database
npm run user:create -- "Liam" "a-strong-password"   # add an account
npm run dev                     # http://localhost:3000
```

For everyday use, run the production build instead:

```bash
npm run build && npm start
```

`npm run dev` compiles each server action the first time it's used, which
makes the page fully reload after the first save on a freshly loaded page
(the entry is still saved). The production build doesn't do that.

On Windows without `openssl` on PATH, generate `APP_SECRET` with PowerShell
(uses the cryptographic RNG, not the non-secure `Get-Random`):

```powershell
$b = New-Object byte[] 32
([System.Security.Cryptography.RNGCryptoServiceProvider]::new()).GetBytes($b)
[Convert]::ToBase64String($b)
```

`db:push` is the quick path for prototyping. For real projects use migrations:

```bash
npm run db:generate             # write a SQL migration from schema.ts
npm run db:migrate              # apply it
```

## Trying things locally

`npm run local` starts Volt on http://localhost:3100 with a Postgres of its own
in `.local` (gitignored) and made-up data: accounts "Test" (password
`volt-test`, admin) and "Partner" (`volt-partner`), two years of entries. The
`DATABASE_URL` in `.env` is never used, so nothing there can touch real data.
Delete `.local` to start over.

`npm test` runs the checks in `tests/` on the money and date maths.

## Auth: password-only accounts

Accounts live in the `users` table. There's no public signup — an admin makes
accounts on the **Beheer** page (see *Admin page* below), or from the CLI:

```bash
npm run user:create -- "Liam" "a-strong-password"
```

- The **name** is just a label for managing/greeting the account; it's never
  typed at login.
- Login is by **password only** — so each account's password must be unique. The
  script refuses a password already used by another account.
- Re-running with an existing name overwrites that account's password (a reset).

Passwords are stored as a salted **scrypt** hash (`src/lib/password.ts`), never
plaintext — a leaked database can't be reversed into passwords. The login server
action loads the accounts and finds the one whose hash matches; on success it
mints a **signed, httpOnly** session cookie carrying the user's id (HMAC-SHA256
over `<userId>.<issuedAt>`, keyed by `APP_SECRET`). `requireUser()` (in
`src/lib/session.ts`) verifies that cookie on every protected route/action and
returns the user id, or redirects to `/login`. It also checks that the account
still exists (one primary-key lookup per request): the cookie stays validly
signed after an account is deleted, so without that a deleted account's open
session would keep showing an empty planner.

Each account's data is private: `expenses` and `settings` carry a `userId`, and
**every query is scoped by it** so accounts never see each other's budgets.

## Admin page

Accounts with `users.is_admin` get a **Beheer** card on the account page
(`/account#beheer`; `/beheer` leads there too):

- **Accounts** — create one (name + password), give one a new password, or
  delete one. Deleting takes everything in the account with it, so it is two
  steps: *Verwijderen* opens a confirmation (`?verwijder=<id>`) that says what
  will be lost, and only *Definitief verwijderen* does it. You can't delete the
  account you're logged in with.
- **Households** — create and remove households, and pick each account's
  household from a dropdown (it saves on change). Removing a household only
  unlinks its members.

Creating and resetting refuse a password another account already uses (login is
by password alone) and a name that only differs in capitals. Passwords are
typed as plain text there, because the admin has to pass them on; they're still
stored hashed, so they can be replaced later but never looked up.

Every admin action calls `requireAdmin()` itself — hiding the menu item
protects nothing, since server actions can be called by anyone logged in.
Others don't get to see the card, and its actions check for themselves.

Admin rights are granted from the CLI only, never from the app:

```bash
npm run user:admin -- "Liam"            # make an account admin
npm run user:admin -- "Liam" --revoke   # take it away
npm run user:admin                      # list the admins
```

## Core logic

Pure functions in `src/lib/budget.ts`, no I/O:

- Every expense is normalized to a **monthly equivalent**.
- **Regular** = weekly / biweekly / monthly (what you actually pay each month).
- **Reserve** = anything less frequent than monthly, divided down to a monthly
  set-aside (a yearly €1.200 bill → €100/month).
- **One-time** costs and **one-time income** (holiday pay, a refund) are filed
  against a single month (`YYYY-MM`) and are *not* normalized — they hit only
  the month they belong to.
- `summarize(income, expenses, oneTime, oneTimeIncome)` returns `remaining`
  (income + oneTimeIncome − regular − reserve − oneTime), `regularTotal`,
  `reserveTotal`, `oneTimeTotal`, `oneTimeIncomeTotal`, and a per-bill reserve
  breakdown.

Belgian euro formatting (`nl-BE`, "€ 1.234,56") lives in `src/lib/format.ts`.

## Months

The planner is scoped to a month via `?month=YYYY-MM` (defaults to the current
one). Recurring costs are month-independent, so they show up in every month;
one-time costs and income only appear in theirs. That makes browsing back
through previous months a real overview rather than a snapshot.

Month keys are plain strings and all arithmetic is integer math
(`src/lib/month.ts`) — nothing can drift across a timezone boundary into the
wrong month. An invalid or missing `?month=` falls back to the current month.

Each one-time entry has a date (`entry_date`, a plain calendar day) and the
date decides its month — `month` is derived from it on insert. The form's date
field starts on today (Belgian time) and is limited to the month being viewed;
in another month it starts on the nearest day of it (the last day of a past
month), so an entry can't vanish into a month you aren't looking at. Each row
shows its date ("19 okt", with the year when it isn't this year).

Both one-time lists sort newest first by default (same-day entries: latest
added first); each list has a "Nieuwste eerst / Oudste eerst" choice once it
holds two or more entries. The choice is remembered per browser in a
`vlot_oldest_first` cookie the server reads, so the list renders in that order
from the start (`src/lib/list-sort.ts`).

Careful with the `created_at` columns: they're `timestamp` *without* time zone
holding the database's UTC clock time, and node-postgres reads them as
server-local time — hours off. Resolve them in SQL first (`created_at at time
zone current_setting('TimeZone')`), as the statistics page does.

## Households: the shared view

Accounts can be linked into a household (`households` table,
`users.household_id`). Linked accounts get a **Samen** page (`/samen`) with the
month switcher: the combined amount left over, the combined income split into
fixed costs / set-asides / one-time costs / left, a per-person table, and
one-time costs totalled per category across the household. Each member's month
is calculated exactly as on their own planner, frozen months included.

It shows **totals only** — per person and per category — never anyone's
individual entries, except those someone marked as **Gedeeld**. Such a cost was
paid for everyone: **Verrekenen** splits all of them evenly since the start,
minus what was paid back (`settlements`), and shows who owes whom
(`src/lib/settle.ts`, in cents). A shared fixed cost counts every month from the
one it was marked in, at its monthly amount; finished months use what their
snapshot says. The split is over the current members. The menu item only appears for accounts that share a
household with at least one other account.

Linking is done on the admin's **Beheer** page, or with a command:

```bash
npm run household -- link "Thuis" "Liam" "Sabrina"   # create/extend a household
npm run household -- unlink "Sabrina"                # take an account out
npm run household -- list
```

## History: frozen months

Income and recurring costs have one current value each, so on their own a
raise or a rent increase would rewrite every past month. Instead a finished
month is **frozen**: its income and recurring costs are copied into
`month_snapshots` (one row per account and month), and from then on that month
is calculated from the copy. One-time entries are dated already and need none.

Freezing is lazy (`src/lib/history.ts`): `ensureSnapshots` runs at the top of
the planner and statistics pages and before every action that changes income
or recurring costs, so the copy is always taken before a change can land. It
covers every finished month from the account's first month; months from before
that keep using current values.

When a frozen month is on screen the planner's results panel says so and
offers "Herbereken met de bedragen van nu", which re-freezes that month from
the current values — for when the old amounts were already out of date. The
editable lists (recurring costs, income) always show today's values.

## Due dates for set-asides

A non-monthly recurring cost can carry a "next due" date (`expenses.next_due`,
set through the row's pencil). From it `src/lib/reserve.ts` works out what
should be set aside for that bill by now: for an amount A every P months with n
monthly set-asides still to come before the due month, A × (P − n) / P. A due
date in the past means that bill was paid, so it rolls forward by the
frequency. The results panel shows each bill's due date and that amount, the
total that should be set aside, and — against `settings.reserve_balance`, what
the user says is actually there — whether they're on schedule or short. Bills
without a due date are left out of that total (and the panel says so).

## Search and export

`/zoeken` lists every one-time cost and income across all months, newest
first and grouped per month, with a search on name, note and category ("boodschappen" also finds a linked
Lidl; case-insensitive, `%` and `_` are matched literally), and filters on
kind, period and amount. It loads 100 entries at a time: "Toon
meer" fetches the next page after the last entry on screen (date and id, on the
`(user_id, entry_date, id)` indexes), and the count and totals are worked out
by the database. The CSV still holds every match. Two CSV downloads come from
`/export`: the list as filtered (`?soort=eenmalig&q=…&type=…`) and the
recurring costs (`?soort=vast`). The route answers 401 without a session.

`/gegevens` (in the menu) offers those two CSVs and a full **JSON back-up**
(`/export?soort=alles`): settings, recurring and one-off costs, one-off income,
budgets, categories (links and empty ones), quick-adds and frozen months,
without database ids. There
is no import; the file is there so your data is never only in Volt.

The CSV is written for Belgian Excel (`src/lib/csv.ts`): semicolons, decimal
commas, `dd/mm/yyyy`, a UTF-8 byte-order mark, and a leading apostrophe on
names that start with `=`, `+`, `-` or `@` so Excel can't run them as formulas.

## Nightly backup

`npm run backup` (`scripts/backup.mjs`) writes every table of the database,
all rows, to `D:\Backups\volt\volt-YYYY-MM-DD.json` (or `VOLT_BACKUP_DIR`),
keeps the newest 30 and logs to `backup.log` there. It writes at most one file
per day (Brussels date); `--force` writes again. The file holds password
hashes and financial data, so the folder stays out of git and private.

Dates and timestamps are stored as the exact text Postgres has (through
`scripts/backup-lib.mjs`): as JS Dates they shift by the time zone.

**Restoring** (`scripts/restore.mjs`):

```bash
npm run restore                          # list the backups
npm run restore -- latest                # show what it would do, change nothing
npm run restore -- volt-2026-12-20.json  # the same for that file
npm run restore -- latest --yes          # do it
```

With `--yes` it first saves the current data as
`volt-before-restore-<time>.json` (never pruned; restoring that undoes the
restore), then empties and refills every table in one transaction, parents
before children, and moves the id counters past the restored ids. Tables the
backup lacks end up empty; columns added since get their defaults. Don't use
the app meanwhile.

On this PC a Windows scheduled task, **Volt backup**, runs it through
`scripts/backup-hidden.vbs` (no console window) at 03:00 and two minutes
after logon, with "run as soon as possible after a missed start". A night the
PC was off is caught up when it starts. To recreate the task:

```powershell
$action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument '"D:\Projectjes\Personal\volt\scripts\backup-hidden.vbs"'
$night = New-ScheduledTaskTrigger -Daily -At 3am
$logon = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"; $logon.Delay = "PT2M"
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RunOnlyIfNetworkAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
Register-ScheduledTask -TaskName "Volt backup" -Action $action -Trigger $night,$logon -Settings $settings
```

## Budgets

A budget is a monthly amount for one category of one-time costs (`budgets`
table, one per account and name). An entry counts toward it when its name
matches after the same normalisation quick-adds use, so "boodschappen" and
"Boodschappen" are one category. The planner's *Budgetten* section adds,
edits (saving an existing name replaces its amount) and deletes them, and shows
a meter per budget for the month being viewed: on track, nearly used up (from
80%), or over. The statistics page shows the same meters, fullest first. The
math is in `src/lib/budgets.ts`.

## Categories

Names can be put in a category on `/categorieen` (in the menu): link "Lidl" and
"Colruyt" to "Boodschappen" and a Boodschappen budget counts all three, and the
statistics, year and household pages show them as one. A link is one row in
`category_links` (account, normalised name, category). Linking a name to a name
that is itself linked follows it to its category, so there is only ever one
level. The entries keep their own names; `inCategories` (`src/lib/categories.ts`)
renames them only where they are added up. Every budget is a category too, so it
shows on the page even before anything is linked to it. A category can also be
made empty ("Nieuwe categorie", stored in `categories`) to drag names into later.

The pencil on a card renames a category everywhere: the names in it, its budget,
and its empty-category row. If costs carry the old name itself, that name gets
linked to the new one so they keep counting. The bin removes a category without
a budget; its names count as themselves again.

On the statistics and year pages, a category bar made of several names opens
(a native `<details>`) to show what is in it: Lidl € 40, Colruyt € 25, … with
each name's share of the category (`categoryParts` in `src/lib/categories.ts`).

Names can be dragged onto a category card, and back to "Nog zonder categorie" to
take them out (`categorieen/drag.tsx`). A mouse drag starts once the pointer
moves; on a touch screen after holding a name for 300 ms, so swiping past the
chips still scrolls. The page scrolls along near the screen edges, the bottom
menu hides while dragging, and every move gets an undo toast. The forms stay
for keyboard use.

Budgets that are nearly used up or over are also listed in a strip at the top
of the planner, with a link that scrolls to (and unfolds) *Budgetten*. Adding a
one-off cost whose name has a budget answers with a toast saying where that
budget now stands.

## Undo

Deleting a recurring cost, a one-off cost or income, or a budget shows a toast
with *Ongedaan maken*. The delete action returns the removed row inside a token
signed with `APP_SECRET` (`src/lib/undo.ts`); undo sends it back and the row
is inserted again with its old id, so it returns to its old place. Nothing is
stored on the server, and a token only works for the account that made it, for
ten minutes. Toasts come from `src/app/toaster.tsx` (`showToast()` from any
client component).

## Month recap

During the first ten days of a month the planner opens with a look back at
the month before: what was left of the income, the change against the month
before that, the biggest spending category and how many budgets held (at
today's budget amounts). Closing it is remembered per month in a cookie. Pure
math in `src/lib/recap.ts`, the card in `src/app/month-recap.tsx`.

## Vandaag, tasks, appointments and birthdays

`/` is the day: a line to add something, today's birthdays, appointments and
tasks (with the ones that are late), the coming week, the balance and what goes
off. The budget planner is at `/planner`; old `/?month=` links go there.

- The line (`src/lib/quick-plan.ts`) takes a day, a time and a price off the end
  of what's typed: with a time it's an appointment, otherwise a task. Ctrl+K
  does the same.
- **Tasks** (`/taken`) may have a day, a rhythm and a price. A repeating one
  moves to its next day when ticked off, counted from `anchor_day`, so the 31st
  comes back after February. A price is expected in the balance until the task
  is done, and is then booked as a one-time cost; undoing takes it back.
- **Appointments** live in the agenda. **Birthdays** (`/verjaardagen`) can have a
  present's budget, expected on the day until "Gekocht" books it.
- The date logic is in `src/lib/plans.ts` (pure, tested), the queries in
  `src/lib/load-plans.ts`, the actions in `src/app/plan-actions.ts` and the forms
  and rows in `src/app/plans/`.
- The morning notification has a message of its own for the day, and names a
  birthday a week ahead. The calendar link has them too; only appointments with
  a time show as busy there.

## Agenda

`/agenda` shows a month as a calendar, a week with a row per day (`?week=` any
day of it) or a year as twelve small months (`?jaar=`): fixed costs, incomes, automatic
transfers, savings goals with a date and everything entered by hand. With an
account linked to the budget (Vermogen), each day also shows the balance it
leaves, worked out in `src/lib/agenda.ts`. Each day also adds up what is on it,
as a plus or a minus; a savings goal is left out, no money moves that day. Something planned is an ordinary
one-time entry on a later day, so it needs no table of its own and counts in its
month on every page. A repeated one is saved as that many entries. With a mouse
an entry can be dragged to another day. A past month lists only what was
entered: its fixed costs may have been different then.

Past days are coloured by what was spent on them, fixed costs left out
(`src/lib/spending.ts`): four equal groups from cheap to dear within that year.
The year also shows the average per weekday.

Quick search plans too: `tandarts 80 15/1`, `bakker 5 morgen`
(`src/lib/when.ts` reads the date).

## Reminders

On the account page a phone or computer can be signed up for notifications. Each
morning Vercel calls `/api/herinneringen` (`vercel.json`, 6:00 UTC, so between 7
and 9 in Belgium; its free plan picks the minute). Every account with a device
then gets at most one notification: the costs coming up, and a warning when the
linked account drops below zero within two weeks. Nothing to say, no
notification. What it says is worked out in `src/lib/reminders.ts`; what was
said before is kept in `reminder_settings`, so a missed morning is made up for.

There's nothing to set up: the keys browsers ask for are derived from
`APP_SECRET` (`src/lib/push.ts`). Change that and devices have to sign up again.
Set `CRON_SECRET` in Vercel to let only Vercel start the job. An iPhone only
allows notifications for an app on the home screen.

Sunday evening Vercel calls `/api/weekoverzicht` (17:00 UTC, between 18 and 20 in
Belgium). It says what the week cost next to the eight before it, the largest
category, what next week brings and which budgets are used up
(`src/lib/weekly.ts`).
 The service worker isn't
registered in development, so try it with a production build.

## The agenda in other calendar apps

The account page makes a secret link (`calendar_feeds`) that Google, Apple or
Outlook can follow: `/api/agenda/<token>.ics`, built in `src/lib/ical.ts`. It holds
this month's and next year's fixed costs, incomes, transfers and goals, and
planned entries; what was already spent isn't in it. Whoever has the link can
read along, so it can be replaced or turned off, and the amounts can be left out.

## Claude, also by voice

`/api/mcp` is a connector for Claude (MCP, `src/lib/connector.ts`): it reads the
agenda, tasks, balance and budgets, adds tasks, appointments, birthdays, one-time
costs and income, and ticks tasks off. It can't change or delete anything, and
leaves out investments, net worth and imports.

Each account makes its own key under Account, "Praten met Volt". Only its hash is
kept (`connector_keys`), so it's shown once; a new one replaces it. In
[Claude's connectors](https://claude.ai/customize/connectors) add a custom one with
the address, and the key as **API key**, sent as **Authorization: Bearer**.

What Claude sends is checked by the same rules as the forms
(`src/lib/plan-input.ts`).

## Bank import

`/inlezen` reads the CSV a bank exports. The file stays in the browser
(`src/lib/bank.ts` finds the columns by their heading); only fingerprints of its
lines go to the server, to skip those of an earlier import (`bank_rows`), and
then the lines you choose. Lines that look like a fixed cost or something
entered by hand start unticked. An import can be undone in one go.

Several files can be chosen or dropped at once. A line that is in two of them
counts once, and a file that can't be read is named without holding up the
others. The same amount leaving one file and arriving in another within three
days is taken for a transfer between your own accounts and starts unticked.

## Movement

Animations live in `src/app/motion` and at the end of `globals.css`; there is no
animation library. Lists use `AnimatedList` (rows need a stable `key`, the list a
`key` for its month), charts `DrawIn` with `.grow-x`, `.grow-y`, `.wipe-in` or
`.sweep`. Anything new has to stand still under `prefers-reduced-motion`:
`calm()` in script, the last block of `globals.css` in styles. Ctrl+K and arrow
keys never animate.

## Quick search

Ctrl+K (or ⌘K) opens `command-menu.tsx`: a page name goes there, "colruyt
23,50" adds that cost for today, anything else searches.

## Statistieken

`/statistieken?month=YYYY-MM` looks at one month at a time, with the same month
switcher as the planner:

- **Where the money went** — the month's income as one segmented bar: fixed
  costs, set-asides, one-time costs and what's left. When costs exceed income
  the bar spans the costs and a marker shows where the income ran out.
- **Four tiles** — one-time spending (against the month before *at the same
  day*, so a month in progress is compared fairly), average per day, what's
  still free per day, and the largest expense.
- **Spending through the month** — the running total of one-time costs per
  day against the month before, with a crosshair tooltip (pointer, touch and
  arrow keys).
- **Where it went** — one-time costs grouped by name (case-insensitive, tail
  folded into "Overige"), each with the month before alongside. A donut on
  top shows each category's share; the bars below wear the slice colours, so
  the list is its legend (hover a slice for its amount).
- **Per month** — up to six months of one-time costs; a column opens its month.
  Never starts before the account's first month.
- **Day by day** — a calendar with what each day cost; a day opens its entries.
- **Categories over the months** — a table with an average that leaves out the
  month in progress; an amount opens the entries behind it.
- Largest expenses and recurring costs as monthly amounts.

The math is pure, in `src/lib/stats.ts`. A finished month uses its frozen
income and recurring costs (see *History: frozen months*); the current month
uses today's.

No chart library: the charts are HTML and a little SVG. Fills use the
`--color-chart-*` tokens in `globals.css`, chosen per theme and checked for
lightness, chroma, colour-blind separation and contrast on the card surface —
`--color-chart-1..4` are validated *in that order*, so re-run the checks before
reordering or changing one.

## Beleggen (BUX import)

`/beleggen` (in the account menu / drawer) reads the transaction history CSV
that the BUX Zero app exports. Rows are stored in `investment_rows`; a row key
(time to the millisecond, transfer type, type, amount, asset) makes a re-import
of the same or a newer, overlapping export add only what is new. *Ingelezen
gegevens wissen* removes them all again.

The overview (`src/lib/portfolio.ts`, pure) uses the euro cash rows: BUX writes
a trade as a share row plus a cash row, and the cash row carries the share and
quantity too. It shows net deposits, cash, BUX's realised result on sales,
dividend and interest, fees, beurstaks (TOB), the holdings at average cost
(with a donut), a per-year table, what was sold, and a filterable list of
transactions. Shares from splits and spin-offs count at no cost. The export has
no current prices; those come from Yahoo Finance (`src/lib/quotes.ts`: public
chart and search endpoints, no key, cached 15 minutes, only ISINs and tickers
are sent). Each share's symbol is found once from its ISIN (or name) and
stored in `asset_symbols`: the listing in BUX's currency closest to the last
BUX price wins; *Koersbronnen* lets you set a ticker by hand. Foreign prices
are converted with Yahoo's EUR rates. The headline is the account value
(holdings plus cash), as BUX shows it.

A period (`?van=&tot=`: Alles, Dit jaar, 12 maanden, Vorig jaar or two dates)
values the account at the close of the day before the start and at the end
(`src/app/beleggen/valuation.ts`), so the result is end value − start value −
net deposits, and the percentage is Modified Dietz (deposits weighted by how
long they were in). Old closing prices are multiplied back by later splits
(Yahoo adjusts them, BUX's share counts are the real ones); a share without a
price is valued at its last BUX trade price.

*Waarde door de tijd* (`value-chart.tsx`, data from `valueSeries`) draws the
value per day (periods up to about a year) or per week, against what was put
in (or, for a period, the start value plus deposits since). It replays the
transactions for share counts and cash and uses daily Yahoo closes even for
weekly points: a weekly bar that straddles a split mixed before and after. Each row of
*Wat je nu hebt* opens the same chart for that holding (`holding-row.tsx`):
its value against the euro put into it (buys minus sales, plus its value at
the start of a period). Items under *Verkocht* open it too, cut off a week
after the last sale; at the end the gap between the lines is the result.

*Dividend en rente* (`stacked-columns.tsx`, bucketed by `buckets` in the page) shows net dividend (teal) with
interest on cash stacked on top (amber) per month, or per quarter when the
period is longer than two years, with who paid in each column's tooltip, and
next to it the total per holding plus the interest. *Kosten en taks* uses the same chart for the
subscription, trading fees and TOB (blue, orange, purple), with the split
next to it and the total as a share of what was deposited. *Stortingen* uses it for
deposits (blue) with BUX's bonus on top (amber), plus the count, average,
periods with a deposit and the largest period. Withdrawals are not stacked
(that would add them up); they are named beside the chart. Check: the sum of all cash
movements equals BUX's own cash balance.

## Vermogen (net worth)

`/vermogen` (in the menu) adds up the BUX account at live prices and the
accounts filled in by hand, minus debts. `wealth_accounts` holds each account
or debt and `wealth_balances` one amount per account per day, which holds until
the next one; a debt is stored as a positive amount still owed. The math is in
`src/lib/wealth.ts`. In these fields "15.000" is fifteen thousand.

The chart (the same `value-chart.tsx` as Beleggen, without the grey line)
starts at the first balance filled in, not at the first BUX trade: before that
the total would be BUX alone and then jump. An account counts from its first
balance, so older balances can be added to go further back. The difference with
a month ago only shows when everything already counted then. What is set aside
for bills (*Due dates*) isn't added: that money already sits on an account.

A house, vehicle or other possession can change a percentage a year by itself
(`yearly_change`), counted on from its last balance. **Spaardoelen**
(`savings_goals`, `src/lib/goals.ts`) follow an account or an amount kept by
hand; goals on one account share its balance, soonest date first.

### Automatic updates

One account can follow the budget: from after its last balance, one-time costs
and income count on it by date, and each fixed income (`fixed_incomes`, summed into
`settings.monthly_income`) and monthly cost on its own `pay_day` (none = the
1st). Other costs go by their date; less-than-monthly ones are skipped without
one. Moving a day moves what was booked since the last balance. `wealth_rules` are transfers that repeat (pension saving on the
1st, a deposit to BUX); one tied to a fixed cost uses its amount, and replaces
that cost's normal payment so it goes off once.

`lib/wealth-book.ts` writes what came due to `wealth_movements` on the next
visit, so changing an amount only affects later ones, and an undone movement
stays undone. One-time entries aren't stored there; they're added up live. A
new balance always wins: only what moved after it counts, including one-time entries
added later on the day it was filled in (`saved_at`).

A BUX deposit can be split over shares. `beleggen/planned.ts` turns the ones
after the last import into estimated rows: shares at that day's close, TOB at
the rate last paid on that share, the subscription, no trading fee (the BUX plan
has none). They're never stored and disappear once an import reaches past them.
Dividends and interest aren't estimated.

## Jaaroverzicht

`/jaar?year=YYYY` puts a year side by side: what was left in total, income and
costs, the best and weakest month, a column per month around a zero line
(above = money over, below = a shortfall), the same figures as a table with
totals, and the year's one-time costs per name plus the largest ones. A column
or a month name opens that month's statistics.

Only months the account was in use count: from its first month (creation, or an
earlier month an entry was filed under) up to the current one. Months still to
come are left out rather than projected. The current month is included but
marked as running, and it is never the "best" or "weakest" month — those need
two finished months. The year switcher stops at the first and the current year.

Each month is calculated like everywhere else: a finished month from its frozen
income and recurring costs, the current one from today's (`monthBases` in
`src/lib/history.ts` fetches the year's snapshots in one query). The math is
pure, in `src/lib/year.ts`.

## Install as an app

Volt can be put on a phone's home screen and then opens full-screen, without
the browser bars:

- **Android (Chrome):** menu ⋮ → *App installeren* / *Toevoegen aan
  startscherm*. Long-pressing the icon offers shortcuts to Statistieken,
  Jaaroverzicht and Zoeken.
- **iPhone (Safari):** share button → *Zet op beginscherm*.

This needs the app to be served over **https** (or `localhost`); over plain
http on the local network a phone only makes a bookmark that opens in the
browser.

What makes it work: `src/app/manifest.ts` (name, colours, icons, shortcuts),
the PNG icons in `public/icons/` (rounded ones, plus full-bleed "maskable" ones
the launcher crops to its own shape) and `src/app/apple-icon.png` for iOS — all
rendered from the shapes in `icon.svg`. A `theme-color` meta tag follows the
light/dark toggle (`src/lib/theme.ts`) so the status bar matches the page.
### Offline

`public/sw.js` (registered in production only, by `service-worker.tsx`) keeps
a copy of every page as it loads. Without a connection the last copy of a
page opens; a page never opened shows a short "Je bent offline" page. Build
files are cached too; everything else, including saving, always goes to the
server. The login page throws the saved pages away, so they don't outlive a
logout.

One-off costs and income added without a connection (or when the request
fails) are kept in the browser's localStorage and sent when it's back online,
or on the next page load (`offline-queue.tsx`); a chip says how many are
waiting. Each queued entry remembers its account and is only sent by that
account.

## Look

Soft and calm on purpose: white, well-rounded cards on a sage ground
(`#f3f4f1`), one deep green (`#1f5e45`) for what matters, and a dark menu
pill. Text is set in Inter, headings and big amounts in Bricolage Grotesque
(both through `next/font`, self-hosted). All colours are tokens in
`globals.css`, with a neutral graphite version under `.dark` (only the green carries colour); the chart
colours are separate and unchanged.

- **The green card** (`SummaryHero` in `results-panel.tsx`) says what's
  left in the month, with tiles for income, fixed costs, reserve and one-offs.
  It turns red-brown when the month comes up short. On phones it sits above
  the lists; on desktop it heads the right-hand column.
- **Letter tiles** (`letter-tile.tsx`): each expense row starts with its
  first letter on a pastel square. The colour comes from the name, so
  "Boodschappen" is the same colour everywhere.

## Feel

Small touches, following a set of design rules:

- Buttons give a little when pressed; icon buttons have a 44px hit area.
- Folding sections slide open and shut (and can't be tabbed into while shut).
- The green card's total rolls to its new value like an odometer
  (`rolling-amount.tsx`).
- Add and save buttons go "Bezig…" → "Toegevoegd ✓" → back
  (`form-feedback.tsx`); a refused amount or a wrong password shakes that
  field and puts the cursor back in it.
- Toasts stop counting down while you touch them or the app is in the
  background, so "Ongedaan maken" can't slip away.
- Switching theme changes every colour at once instead of fading unevenly.
- Empty lists offer a button to go and fill them.
- All motion is off with the system's reduce-motion setting.

## Navigation

- **Header.** A small line names the month or year on screen ("Volt ·
  Oktober 2026"), with the page name big below it. When that isn't the current month or year
  a "Naar deze maand" / "Naar dit jaar" button sits next to it
  (`src/lib/where.ts`). Below `lg` the header sticks to the top of the
  screen, so this stays in view while scrolling.
- **Bottom menu** (phones and tablets, `bottom-nav.tsx`): a green pill
  floating above the bottom edge. Vandaag, Agenda, Taken and Planner are icons,
  with the current page in a light pill with its name; *Meer* opens the side
  drawer (`nav-drawer.tsx`), the same green menu as on a computer, with the balance
  and what comes next on top. Both sit in the root layout, so they stay while a page
  loads.
- **Desktop menu** (`lg` and up, `side-nav.tsx`, styles at the end of
  `globals.css`): a green bar down the left. On top the linked account's balance
  and the next three costs or incomes (`side-peek.tsx`), then the pages, with the
  current one as a tab that runs into the page, and your account, the theme and
  logout at the foot. The button at the top, or Ctrl+B, folds it to its icons, so
  no name or amount is in view; that's kept in a cookie. Between 1024 and 1280 pixels it's a strip of icons that opens
  under the mouse. It sits in the root layout, so it stays while a page loads.
- **Date picker** (`date-picker.tsx`): every date field uses the same
  calendar in Volt's style instead of the browser's own: weeks start on
  Monday, the title opens a grid of months, days outside the allowed range
  are greyed out, "Vandaag" and (for optional dates) "Wissen". It floats
  above the page, so a card can't cut it off, and works with the arrow keys.
- **Month picker.** The month between the arrows is a button that opens a grid
  of months with its own year arrows (`month-picker.tsx`); tapping the year
  there opens a grid of years, for jumping far back or ahead.

## Loading and touch feel

- **Skeletons.** Every page has a `loading.tsx` that shows grey placeholders
  in the page's own layout (`src/app/skeletons.tsx`). Next prefetches them, so
  a tap on a link shows the next page's shape immediately instead of waiting
  on the database — well inside the ~400 ms (the Doherty threshold) after
  which a wait starts to feel slow.
- **Rubber-band overscroll.** Dragging past the top or bottom of a page pulls
  it along with growing resistance and springs it back (`rubber-band.tsx`,
  moving `#app-root`). iPhones do this natively, so it only runs on other
  touch devices, where it replaces the browser's own edge effect; that also
  turns off the browser's pull-to-refresh, so it has its own: pull down at the
  top until the arrow says "Loslaten om te vernieuwen" and let go to reload. It stays off for "reduce motion" and for mouse/trackpad.
- **Swipe on a row.** On a touch screen a cost or income row slides with the
  finger (`swipe-row.tsx`): left past ~100px deletes it (through its own delete
  button, so the undo toast follows), right opens the edit form. Less than that
  springs back; a mostly vertical drag is left to scrolling. Mouse and keyboard
  keep the row's buttons.

## Planner layout

The **Indeling** button next to the month switcher opens an editor
(`?indeling=1`) where the planner's sections can be moved up or down and
hidden. The layout is saved per account in `settings.planner_layout` (null =
default) and always read through `parseLayout` (`src/lib/planner-layout.ts`),
which drops unknown section ids and appends sections it doesn't mention — so a
section added to the app later shows up for everyone. Hidden sections are
listed under the planner with a link back to the editor; "Standaard herstellen"
resets everything.

## Collapsible sections

Every planner section folds away to its header line, which keeps showing the
section total. Which sections are folded is stored in a `vlot_collapsed` cookie
(`src/lib/collapse.ts`) rather than localStorage, because the server can read a
cookie: a folded section renders folded from the first byte instead of
flashing open and snapping shut after hydration.

## Quick-adds

One-time costs, one-time income and recurring costs each have a row of
quick-add buttons: one click fills the entry's name (and, for recurring costs,
its frequency) so you only type the amount. The built-ins live in
`src/lib/quick-adds.ts`; each account can add its own with **+ Eigen** (stored
per account in `quick_adds`) and remove them with their ×. A name that already
exists in that category — built-in or custom, ignoring case — is refused.

Built-ins can't be deleted, but each account can hide the ones it never uses
(eye-slash button; stored in `hidden_quick_adds`, unique per account, category
and name). A "n verborgen" toggle lists them, and one click puts a button back
in its original spot.

That uniqueness is a unique *index*, deliberately not a unique constraint:
drizzle-kit reads constraint columns back in an arbitrary order, decides the
constraint changed, and `db:push` then offers to **truncate** the table. Prefer
`uniqueIndex()` for multi-column uniqueness in this schema.

## Where things live

```
src/
  app/
    layout.tsx              # root shell + globals.css + no-flash theme script + theme-color
    manifest.ts             # web app manifest: install to the home screen
    apple-icon.png          # iOS home-screen icon
    page.tsx                # Vandaag: the day, the coming week and the balance
    planner/page.tsx        # planner: requireUser(), reads this user's data, composes UI
    taken/, verjaardagen/   # tasks and birthdays
    plans/                  # client: forms and rows for tasks, appointments, birthdays
    plan-actions.ts         # their server actions
    actions.ts             # setIncome / addExpense / updateExpense / deleteExpense / logout (Zod, userId-scoped)
    app-header.tsx          # the page's title, the phone's drawer and Ctrl+K
    skeletons.tsx           # loading placeholders used by every loading.tsx
    rubber-band.tsx         # client: rubber-band overscroll on non-iOS touch devices
    toaster.tsx             # client: toasts + showToast()
    undo-delete-form.tsx    # client: delete form that offers "Ongedaan maken"
    month-recap.tsx         # planner card looking back at last month (first days of a month)
    swipe-row.tsx           # client: swipe a row left to delete, right to edit (touch)
    letter-tile.tsx         # coloured first-letter square at the start of an expense row
    date-picker.tsx         # client: Volt's own date field and calendar
    rolling-amount.tsx      # client: euro amount whose digits roll when it changes
    form-feedback.tsx       # client: saved label, shake on error, for the forms
    offline-queue.tsx       # client: entries saved offline, sent when back online
    service-worker.tsx      # client: registers public/sw.js, clears saved pages on login
    side-nav.tsx            # client: the desktop sidebar
    bottom-nav.tsx          # client: floating menu pill below lg
    month-picker.tsx        # client: month grid behind the month in the month switcher
    nav-drawer.tsx          # client: the same menu as a side drawer from the left below lg (modal <dialog>)
    theme-toggle.tsx        # client light/dark toggle
    month-nav.tsx           # prev/next month links (?month=YYYY-MM)
    collapsible.tsx         # client fold-away section header (state in a cookie)
    layout-panel.tsx        # planner layout editor: reorder / hide sections
    income-form.tsx         # client form -> setIncome
    expense-form.tsx        # client form -> addExpense + quick-adds
    expense-row.tsx         # client row: inline edit + reorder + delete
    quick-add-bar.tsx       # client quick-add row: built-ins, own buttons, + Eigen, hide/restore
    reserve-balance-form.tsx # client: "what is set aside now" field in the results panel
    budget-section.tsx      # client: budget form + a meter per budget (edit/delete)
    budget-meter.tsx        # one budget as a meter; shared with the statistics page
    one-time-section.tsx    # one-off costs or income: form + month list + total
    one-time-form.tsx       # client add form (name, amount, date) + quick-adds (shared by both)
    one-time-row.tsx        # client row: date, inline edit (name/amount/date), delete
    frequency-select.tsx    # native <select> sharing the Input look
    results-panel.tsx       # three totals + reserve breakdown
    samen/page.tsx          # household view: combined month, per-person table, categories
    zoeken/
      page.tsx              # search form, totals, results grouped per month
      search.ts             # the query, shared with the export
    export/route.ts         # CSV downloads (one-time entries, recurring costs) and the JSON back-up
    gegevens/page.tsx       # download page: back-up and the two CSVs
    categorieen/
      page.tsx              # categories with their names; link and unlink
      forms.tsx             # client: link form with unlinked-name chips, add-to-category
      drag.tsx              # client: drag a name onto a category card
    statistieken/
      page.tsx              # one month: queries, figures, layout
      money-bar.tsx         # income split into fixed / set-aside / one-time / left
      spending-chart.tsx    # client line chart: running total vs the month before
      month-columns.tsx     # one-time costs per month; columns link to their month
      bar-list.tsx          # ranked bars with amount, share and last month's figure
      parts.tsx             # heading / empty note / stat tile, shared with the year page
    jaar/
      page.tsx              # one year: totals, best/weakest month, table, categories
      year-columns.tsx      # what was left per month, columns around a zero line
    beheer/
      page.tsx              # admin: accounts (create / new password / delete) + households
      forms.tsx             # client forms: create account, new password, household picker
      actions.ts            # admin server actions, each guarded by requireAdmin()
    login/
      page.tsx              # password-only gate
      login-form.tsx        # client form -> login action
      actions.ts            # match password against accounts + set cookie
  lib/
    session.ts              # cookie sign/verify (carries userId), requireUser(), requireAdmin()
    password.ts             # scrypt hash/verify for stored account passwords
    budget.ts               # frequency config + pure normalization/summarize
    month.ts                # month + day keys, Belgian "today", month bounds, default day
    stats.ts                # pure statistics math: running totals, categories, trend months, scale
    year.ts                 # pure year math: counted months, per-month figures, totals, best/weakest
    theme.ts                # page background per theme, for the theme-color meta tag
    collapse.ts             # collapsed-sections cookie: ids, parse, serialize
    list-sort.ts            # newest/oldest-first cookie for the one-time lists
    planner-layout.ts       # section order + hidden sections: parse, edit, defaults
    budgets.ts              # pure budget math: spent, remaining, state per budget
    categories.ts           # pure: which category a name belongs to; renaming entries for totals
    category-links.ts       # loads an account's name → category links
    undo.ts                 # signed undo tokens for deletes, restore
    recap.ts                # pure month-recap math
    csv.ts                  # CSV for Belgian Excel: cells, amounts, dates
    reserve.ts              # due dates: next occurrence, months left, should-have-saved
    history.ts              # frozen months: ensureSnapshots, monthBasis(es), refreeze
    household.ts            # which household an account shares, and its members
    quick-adds.ts           # built-in quick-add buttons per category
    where.ts                # header line: which month/year is shown, way back to now
    format.ts               # nl-BE euro + short day labels
    utils.ts                # cn()
  db/
    index.ts                # Drizzle client (node-postgres)
    schema.ts               # users + expenses + one-time expenses/incomes + quick-adds (own + hidden) + settings
  components/ui/            # button, input, label, card
public/icons/               # PNG app icons for the manifest (192/512, rounded + maskable)
scripts/
  create-user.mjs           # provision/reset an account (npm run user:create)
  household.mjs             # link/unlink accounts into a household (npm run household)
  set-admin.mjs             # grant/revoke admin rights (npm run user:admin)
drizzle.config.ts           # migration config
```

## Next pass

- A 12-month cashflow chart (the reserve math already gives the per-month figures).
