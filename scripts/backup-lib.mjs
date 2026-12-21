import { appendFileSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import pg from "pg";

/** Shared by backup.mjs and restore.mjs. */

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// Scheduled tasks start in another folder, so load the project's .env explicitly.
dotenv.config({ path: join(root, ".env") });

export const backupDir = process.env.VOLT_BACKUP_DIR || "D:\\Backups\\volt";

// Dates and timestamps as the exact text Postgres has. Turned into JS Dates
// they shift by the time zone (a "2026-12-12" date became
// "2026-12-11T23:00:00Z") and would restore a day early.
for (const oid of [1082, 1114, 1184]) pg.types.setTypeParser(oid, (v) => v);

export function pool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (.env)");
  return new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
}

export function log(msg) {
  const line = `${new Date().toISOString()} ${msg}\n`;
  process.stdout.write(line);
  try {
    mkdirSync(backupDir, { recursive: true });
    appendFileSync(join(backupDir, "backup.log"), line);
  } catch {
    // Logging must never be the reason a backup or restore fails.
  }
}

export const quote = (name) => `"${String(name).replaceAll('"', '""')}"`;

/** The base tables of a schema, by name. */
export async function tableNames(db, schema) {
  const { rows } = await db.query(
    `select table_name from information_schema.tables
      where table_schema = $1 and table_type = 'BASE TABLE'
      order by table_name`,
    [schema],
  );
  return rows.map((r) => r.table_name);
}

/** Every row of every table in the schema: { name: rows[] }. */
export async function dumpTables(db, schema) {
  const tables = {};
  for (const name of await tableNames(db, schema)) {
    const { rows } = await db.query(`select * from ${quote(schema)}.${quote(name)}`);
    tables[name] = rows;
  }
  return tables;
}

/** Write { createdAt, tables } to `file`, via a temp name so a half file never looks done. */
export function writeBackup(file, tables) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify({ createdAt: new Date().toISOString(), tables }));
  renameSync(tmp, file);
}

export const rowCount = (tables) => Object.values(tables).reduce((n, rows) => n + rows.length, 0);
