import { existsSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";

/**
 * Volt with a database of its own on this computer, to try things without
 * touching the real one:
 *
 *   npm run local
 *
 * Starts Postgres from .local/pg (made the first time), brings its tables up to
 * date and runs the app on http://localhost:3100. The DATABASE_URL in .env is
 * never used: the local one is passed on to everything started here.
 */

const PORT = 5433;
const WEB_PORT = "3100";
const dir = path.resolve(".local/pg");
const env = {
  ...process.env,
  DATABASE_URL: `postgresql://postgres:postgres@localhost:${PORT}/volt`,
  // Its own secret, so a login here is never valid on the real app.
  APP_SECRET: crypto.createHash("sha256").update(`volt-local:${dir}`).digest("base64"),
  VOLT_LOCAL: "1",
};

const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: "postgres",
  password: "postgres",
  port: PORT,
  persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  onLog: () => {},
});

const fresh = !existsSync(path.join(dir, "PG_VERSION"));
if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase("volt");
console.log(`Local database on port ${PORT}.`);

const run = (args) =>
  spawnSync(process.execPath, args, { env, stdio: ["ignore", "inherit", "inherit"] }).status === 0;

let web;
async function stop(code = 0) {
  web?.kill();
  await pg.stop();
  process.exit(code);
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

if (!run(["node_modules/drizzle-kit/bin.cjs", "push", "--force"])) await stop(1);
if (existsSync("scripts/local-seed.mjs") && !run(["scripts/local-seed.mjs"])) await stop(1);
if (process.argv.includes("--db-only")) {
  console.log("Database ready.");
} else {
  web = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", WEB_PORT], {
    env,
    stdio: ["ignore", "inherit", "inherit"],
  });
  web.on("exit", (code) => stop(code ?? 0));
}
