import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; prismaUrl?: string };

function resolveDatabaseUrl(): string {
  const env = process.env;
  // Option A: separate fields (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME)
  if (env.DB_HOST || env.DB_NAME) {
    const auth = `${encodeURIComponent(env.DB_USER || "root")}:${encodeURIComponent(env.DB_PASSWORD || "")}`;
    return `mysql://${auth}@${env.DB_HOST || "localhost"}:${env.DB_PORT || "3306"}/${env.DB_NAME || "recruitment_os"}`;
  }
  // Option B: single DATABASE_URL
  return env.DATABASE_URL?.replace(/^["']|["']$/g, "").trim() || "mysql://root:@localhost:3306/recruitment_os";
}

const url = resolveDatabaseUrl();
if (process.env.DATABASE_URL !== url) {
  process.env.DATABASE_URL = url;
}

export const prisma =
  globalForPrisma.prisma && globalForPrisma.prismaUrl === url
    ? globalForPrisma.prisma
    : new PrismaClient({ datasourceUrl: url });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaUrl = url;
}
