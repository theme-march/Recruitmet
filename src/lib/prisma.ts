import { PrismaClient } from "@prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; prismaUrl?: string };

export function resolveDatabaseUrl(): string {
  const env = process.env;
  // Option A: separate fields (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME)
  if (env.DB_HOST || env.DB_NAME) {
    const auth = `${encodeURIComponent(env.DB_USER || "root")}:${encodeURIComponent(env.DB_PASSWORD || "")}`;
    return `mysql://${auth}@${env.DB_HOST || "localhost"}:${env.DB_PORT || "3306"}/${env.DB_NAME || "recruitment_os"}`;
  }
  // Option B: single DATABASE_URL
  return env.DATABASE_URL?.replace(/^["']|["']$/g, "").trim() || "mysql://root:@localhost:3306/recruitment_os";
}

export function createMariaDbAdapter(connectionUrl: string): PrismaMariaDb {
  const u = new URL(connectionUrl);
  const database = decodeURIComponent(u.pathname.replace(/^\//, ""));
  return new PrismaMariaDb({
    host: u.hostname || "localhost",
    port: Number(u.port || 3306),
    user: decodeURIComponent(u.username || "root"),
    password: decodeURIComponent(u.password || ""),
    // Allow RSA public key retrieval for local MySQL only
    allowPublicKeyRetrieval: u.hostname === "127.0.0.1" || u.hostname === "localhost",
    ...(database ? { database } : {}),
  });
}

export function createPrismaClient(connectionUrl = resolveDatabaseUrl()): PrismaClient {
  return new PrismaClient({ adapter: createMariaDbAdapter(connectionUrl) });
}

const url = resolveDatabaseUrl();
if (process.env.DATABASE_URL !== url) {
  process.env.DATABASE_URL = url;
}

export const prisma =
  globalForPrisma.prisma && globalForPrisma.prismaUrl === url
    ? globalForPrisma.prisma
    : createPrismaClient(url);

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaUrl = url;
}
