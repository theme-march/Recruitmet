import { prisma } from "@/lib/prisma";
import { loadBrandSettings } from "@/lib/settings-server";

export async function GET() {
  const service = (await loadBrandSettings()).softwareName;
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ status: "ok", service, database: "connected", timestamp: new Date().toISOString() });
  } catch {
    return Response.json({ status: "degraded", service, database: "unavailable", timestamp: new Date().toISOString() }, { status: 503 });
  }
}
