import { existsSync, readFileSync } from "node:fs";
import { defineConfig } from "prisma/config";

if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

function resolveDatabaseUrl(): string {
  const e = process.env;
  if (e.DB_HOST || e.DB_NAME) {
    const auth = `${encodeURIComponent(e.DB_USER || "root")}:${encodeURIComponent(e.DB_PASSWORD || "")}`;
    return `mysql://${auth}@${e.DB_HOST || "localhost"}:${e.DB_PORT || "3306"}/${e.DB_NAME || "recruitment_os"}`;
  }
  return e.DATABASE_URL?.replace(/^["']|["']$/g, "").trim() || "mysql://root:@localhost:3306/recruitment_os";
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node --experimental-strip-types prisma/seed.ts",
  },
  datasource: {
    url: resolveDatabaseUrl(),
  },
});
