// Usage: npm run db:setup
// Reads DATABASE_URL from .env, creates the database if missing,
// syncs the Prisma schema (non-destructive) and seeds when the DB is empty.
import { readFileSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";

if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const e = process.env;
if (e.DB_HOST || e.DB_NAME) {
  const auth = `${encodeURIComponent(e.DB_USER || "root")}:${encodeURIComponent(e.DB_PASSWORD || "")}`;
  process.env.DATABASE_URL = `mysql://${auth}@${e.DB_HOST || "localhost"}:${e.DB_PORT || "3306"}/${e.DB_NAME || "recruitment_os"}`;
}
const raw = process.env.DATABASE_URL;
if (!raw) { console.error("DATABASE_URL (ba DB_HOST/DB_NAME) .env e nai"); process.exit(1); }

const u = new URL(raw);
const dbName = decodeURIComponent(u.pathname.slice(1));
if (!/^[A-Za-z0-9_]+$/.test(dbName)) { console.error("Invalid database name:", dbName); process.exit(1); }
const host = `${u.hostname}:${u.port || 3306}`;
console.log(`Database: ${dbName} @ ${host} (user: ${decodeURIComponent(u.username)})`);

const { PrismaClient } = await import("@prisma/client");
const { PrismaMariaDb } = await import("@prisma/adapter-mariadb");

function buildAdapter(targetDb) {
  return new PrismaMariaDb({
    host: u.hostname || "localhost",
    port: Number(u.port || 3306),
    user: decodeURIComponent(u.username || "root"),
    password: decodeURIComponent(u.password || ""),
    ...(targetDb ? { database: targetDb } : {}),
  });
}

// 1) create database if it does not exist (connect without db name)
const admin = new PrismaClient({ adapter: buildAdapter("") });
try {
  await admin.$executeRawUnsafe(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  console.log("✔ database ready");
} catch (e) {
  console.error("✘ MySQL e connect kora jachhe na. MySQL/XAMPP chalu ache? .env er user/password thik ache?\n ", e.message.split("\n").pop());
  process.exit(1);
} finally { await admin.$disconnect(); }

// 2) create tables only when the DB has none (never drops/alters existing data)
const probe = new PrismaClient({ adapter: buildAdapter(dbName) });
let hasTables = true;
try { await probe.$queryRawUnsafe("SELECT 1 FROM `User` LIMIT 1"); } catch { hasTables = false; }
finally { await probe.$disconnect(); }
if (!hasTables) execSync("npx prisma db push --skip-generate", { stdio: "inherit", env: process.env });
else console.log("✔ tables already exist, schema push skipped (existing data untouched)");
execSync("npx prisma generate", { stdio: "inherit", env: process.env });

// 3) seed only when empty
const prisma = new PrismaClient({ adapter: buildAdapter(dbName) });
try {
  const [{ c }] = await prisma.$queryRawUnsafe("SELECT COUNT(*) c FROM `User`");
  if (Number(c) === 0) { console.log("Empty DB — seeding…"); execSync("npm run db:seed", { stdio: "inherit", env: process.env }); }
  else console.log(`✔ ${c} user(s) already present, seed skipped`);
} finally { await prisma.$disconnect(); }
console.log("✔ Done. Run: npm run dev");
