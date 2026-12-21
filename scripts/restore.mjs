import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { backupDir, dumpTables, log, pool, quote, rowCount, tableNames, writeBackup } from "./backup-lib.mjs";

/**
 * Put the database back to a backup made by scripts/backup.mjs.
 *
 *   npm run restore                          list the backups
 *   npm run restore -- latest                show what restoring the newest would do
 *   npm run restore -- volt-2026-12-20.json  the same for that file (name or path)
 *   npm run restore -- <file> --yes          actually restore it
 *
 * Without --yes nothing changes. With it, the current data is first saved as
 * volt-before-restore-<time>.json (never pruned), then every table is emptied
 * and refilled from the file in one transaction: it all happens or none of it.
 * Tables the backup doesn't have end up empty; columns added since the backup
 * get their defaults. Stop the app (or don't use it) while restoring.
 */

const args = process.argv.slice(2);
const yes = args.includes("--yes");
// For testing against a copy; the app only ever uses "public".
const schemaArg = args.find((a) => a.startsWith("--schema="));
const schema = schemaArg ? schemaArg.slice("--schema=".length) : "public";
const target = args.find((a) => !a.startsWith("--"));

const nightly = () =>
  existsSync(backupDir)
    ? readdirSync(backupDir)
        .filter((f) => /^volt-.*\.json$/.test(f))
        .sort()
    : [];

function pickFile() {
  if (target === "latest") {
    const dated = nightly().filter((f) => /^volt-\d{4}-\d{2}-\d{2}\.json$/.test(f));
    if (dated.length === 0) throw new Error(`no backups in ${backupDir}`);
    return join(backupDir, dated[dated.length - 1]);
  }
  for (const candidate of [resolve(target), join(backupDir, target)]) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`backup not found: ${target}`);
}

/** Order tables so every table comes after the tables it references. */
async function insertOrder(db, names) {
  const { rows } = await db.query(
    `select tc.table_name as child, ccu.table_name as parent
       from information_schema.table_constraints tc
       join information_schema.constraint_column_usage ccu
         on ccu.constraint_name = tc.constraint_name and ccu.constraint_schema = tc.constraint_schema
      where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = $1`,
    [schema],
  );
  const parents = new Map(names.map((n) => [n, new Set()]));
  for (const { child, parent } of rows) {
    if (child !== parent && parents.has(child) && parents.has(parent)) parents.get(child).add(parent);
  }
  const order = [];
  const seen = new Set();
  const visit = (n, path = new Set()) => {
    if (seen.has(n)) return;
    if (path.has(n)) throw new Error(`foreign keys form a loop at ${n}`);
    path.add(n);
    for (const p of parents.get(n)) visit(p, path);
    seen.add(n);
    order.push(n);
  };
  for (const n of names) visit(n);
  return order;
}

async function columnsOf(db, table) {
  const { rows } = await db.query(
    `select column_name, data_type, column_default
       from information_schema.columns
      where table_schema = $1 and table_name = $2
      order by ordinal_position`,
    [schema, table],
  );
  return rows;
}

async function main() {
  if (!target) {
    const files = nightly();
    console.log(files.length ? `Backups in ${backupDir}:\n  ${files.join("\n  ")}` : `No backups in ${backupDir}.`);
    console.log('\nShow what a restore would do:  npm run restore -- latest   (or a file name)');
    return;
  }

  const file = pickFile();
  const backup = JSON.parse(readFileSync(file, "utf8"));
  if (!backup?.tables || typeof backup.tables !== "object") throw new Error(`${file} is not a Volt backup`);

  const db = pool();
  try {
    const names = await tableNames(db, schema);
    const plan = [];
    for (const name of names) {
      const { rows } = await db.query(`select count(*)::int as n from ${quote(schema)}.${quote(name)}`);
      plan.push({ name, now: rows[0].n, after: backup.tables[name]?.length ?? 0, missing: !(name in backup.tables) });
    }
    const extra = Object.keys(backup.tables).filter((t) => !names.includes(t));

    console.log(`\nBackup: ${file}\nMade:   ${backup.createdAt}\nInto:   schema "${schema}"\n`);
    console.log("Table                      now  ->  after");
    for (const p of plan) {
      const flag = p.missing ? "  (not in backup: will be emptied)" : "";
      console.log(`${p.name.padEnd(24)} ${String(p.now).padStart(5)}  -> ${String(p.after).padStart(6)}${flag}`);
    }
    if (extra.length) console.log(`\nIn the backup but no longer in the database (skipped): ${extra.join(", ")}`);

    if (!yes) {
      console.log("\nNothing changed. Add --yes to restore; the current data is saved first.");
      return;
    }

    // Safety copy of what is there now.
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const safety = join(backupDir, `volt-before-restore-${stamp}${schema === "public" ? "" : `-${schema}`}.json`);
    const current = await dumpTables(db, schema);
    writeBackup(safety, current);
    log(`restore: saved current data to ${safety} (${rowCount(current)} rows)`);

    const order = await insertOrder(db, names);
    await db.query("begin");
    try {
      await db.query(`truncate ${names.map((n) => `${quote(schema)}.${quote(n)}`).join(", ")} restart identity cascade`);
      let inserted = 0;
      for (const name of order) {
        const rows = backup.tables[name];
        if (!rows?.length) continue;
        const cols = (await columnsOf(db, name)).filter((c) => c.column_name in rows[0]);
        const json = new Set(cols.filter((c) => c.data_type === "json" || c.data_type === "jsonb").map((c) => c.column_name));
        const value = (row, c) => {
          const v = row[c] ?? null;
          return v !== null && json.has(c) ? JSON.stringify(v) : v;
        };
        // Batches well under Postgres' 65535 parameters per statement.
        const per = Math.max(1, Math.floor(30000 / cols.length));
        for (let i = 0; i < rows.length; i += per) {
          const batch = rows.slice(i, i + per);
          const params = [];
          const tuples = batch.map((row) => {
            const slots = cols.map((c) => {
              params.push(value(row, c.column_name));
              return `$${params.length}`;
            });
            return `(${slots.join(", ")})`;
          });
          await db.query(
            `insert into ${quote(schema)}.${quote(name)} (${cols.map((c) => quote(c.column_name)).join(", ")}) values ${tuples.join(", ")}`,
            params,
          );
        }
        inserted += rows.length;

        // Serial ids continue after the highest restored one.
        for (const c of cols) {
          if (!String(c.column_default ?? "").startsWith("nextval(")) continue;
          await db.query(
            `select setval(pg_get_serial_sequence($1, $2), coalesce((select max(${quote(c.column_name)}) from ${quote(schema)}.${quote(name)}), 0) + 1, false)
              where pg_get_serial_sequence($1, $2) is not null`,
            [`${quote(schema)}.${quote(name)}`, c.column_name],
          );
        }
      }
      await db.query("commit");
      log(`restore: ${file} into "${schema}" (${inserted} rows)`);
      console.log(`\nRestored. If anything looks wrong:  npm run restore -- "${safety}" --yes`);
    } catch (err) {
      await db.query("rollback");
      throw err;
    }
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  log(`restore error: ${err?.message ?? err}`);
  process.exit(1);
});
