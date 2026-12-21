import { existsSync, mkdirSync, readdirSync, renameSync, unlinkSync, writeFileSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import pg from "pg";

/**
 * Nightly backup of the whole database: every table in the public schema, all
 * rows, as one JSON file per day.
 *
 *   npm run backup                 write today's backup (skips if it exists)
 *   npm run backup -- --force      write it again anyway
 *
 * A Windows scheduled task ("Volt backup") runs this at 03:00 and at logon, so
 * a night the PC was off is caught up when it starts; one file per day at most.
 * Files go to VOLT_BACKUP_DIR (default D:\Backups\volt), the newest KEEP are
 * kept. Each file holds { createdAt, tables: { name: rows[] } }. It contains
 * password hashes and financial data: keep the folder private.
 */

const KEEP = 30;
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// The task starts in another folder, so load the project's .env explicitly.
dotenv.config({ path: join(root, ".env") });

const dir = process.env.VOLT_BACKUP_DIR || "D:\\Backups\\volt";
const force = process.argv.includes("--force");
const log = (msg) => {
  const line = `${new Date().toISOString()} ${msg}\n`;
  process.stdout.write(line);
  try {
    appendFileSync(join(dir, "backup.log"), line);
  } catch {
    // The folder may not exist yet on the very first error.
  }
};

const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels" }).format(new Date());
const file = join(dir, `volt-${day}.json`);

async function main() {
  mkdirSync(dir, { recursive: true });
  if (existsSync(file) && !force) {
    log(`skip: ${file} already exists`);
    return;
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (.env)");

  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    const { rows: names } = await pool.query(
      `select table_name from information_schema.tables
        where table_schema = 'public' and table_type = 'BASE TABLE'
        order by table_name`,
    );
    const tables = {};
    let total = 0;
    for (const { table_name } of names) {
      const { rows } = await pool.query(`select * from "${table_name.replaceAll('"', '""')}"`);
      tables[table_name] = rows;
      total += rows.length;
    }
    // Write to a temp name first, so a half-written file never looks finished.
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify({ createdAt: new Date().toISOString(), tables }));
    renameSync(tmp, file);
    log(`ok: ${file} (${names.length} tables, ${total} rows)`);
  } finally {
    await pool.end();
  }

  const old = readdirSync(dir)
    .filter((f) => /^volt-\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort()
    .reverse()
    .slice(KEEP);
  for (const f of old) {
    unlinkSync(join(dir, f));
    log(`removed old backup ${f}`);
  }
}

main().catch((err) => {
  log(`error: ${err?.message ?? err}`);
  process.exit(1);
});
