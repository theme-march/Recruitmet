// Usage: node scripts/with-env.mjs <command> [args...]
// Loads .env, builds DATABASE_URL from DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME
// (if set) and runs the command, so Prisma CLI works without a DATABASE_URL line.
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const e = process.env;
if (e.DB_HOST || e.DB_NAME) {
  const auth = `${encodeURIComponent(e.DB_USER || "root")}:${encodeURIComponent(e.DB_PASSWORD || "")}`;
  e.DATABASE_URL = `mysql://${auth}@${e.DB_HOST || "localhost"}:${e.DB_PORT || "3306"}/${e.DB_NAME || "recruitment_os"}`;
}
const [cmd, ...args] = process.argv.slice(2);
const r = spawnSync(cmd, args, { stdio: "inherit", env: e, shell: process.platform === "win32" });
process.exit(r.status ?? 1);
