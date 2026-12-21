import { existsSync, readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { backupDir, dumpTables, log, pool, rowCount, writeBackup } from "./backup-lib.mjs";

/**
 * Nightly backup of the whole database: every table in the public schema, all
 * rows, as one JSON file per day. Restore one with scripts/restore.mjs.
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
const force = process.argv.includes("--force");
const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Brussels" }).format(new Date());
const file = join(backupDir, `volt-${day}.json`);

async function main() {
  if (existsSync(file) && !force) {
    log(`skip: ${file} already exists`);
    return;
  }
  const db = pool();
  try {
    const tables = await dumpTables(db, "public");
    writeBackup(file, tables);
    log(`ok: ${file} (${Object.keys(tables).length} tables, ${rowCount(tables)} rows)`);
  } finally {
    await db.end();
  }

  // Only dated nightly files are pruned; "before restore" copies are kept.
  const old = readdirSync(backupDir)
    .filter((f) => /^volt-\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort()
    .reverse()
    .slice(KEEP);
  for (const f of old) {
    unlinkSync(join(backupDir, f));
    log(`removed old backup ${f}`);
  }
}

main().catch((err) => {
  log(`error: ${err?.message ?? err}`);
  process.exit(1);
});
