import { withApiAccess } from "@/lib/api-access";
export const POST = withApiAccess("demands/[id]/documents", POSTHandler);
export const DELETE = withApiAccess("demands/[id]/documents", DELETEHandler);
import { officeScope, requireSuperAdmin } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { MAX_DEMAND_DOCUMENTS, readDocuments, removeStoredDocument, storeDemandDocuments } from "@/server/demand-documents";

async function load(id: string, session: NonNullable<Awaited<ReturnType<typeof getSession>>>) {
  const demand = await prisma.demand.findFirst({ where: { id, company: officeScope(session) }, select: { id: true, requirements: true } });
  if (!demand) throw new AppError("NOT_FOUND", "Work category not found.", 404);
  return demand;
}

async function POSTHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    requireSuperAdmin(session);
    const { id } = await params;
    const demand = await load(id, session);
    const form = await request.formData();
    const files = form.getAll("documents").filter((f): f is File => f instanceof File);
    const existing = readDocuments(demand.requirements);
    if (existing.length + files.filter((f) => f.size > 0).length > MAX_DEMAND_DOCUMENTS)
      throw new AppError("TOO_MANY_FILES", `At most ${MAX_DEMAND_DOCUMENTS} documents can be attached.`, 422);
    const added = await storeDemandDocuments(files, session.userId);
    const prev = (demand.requirements ?? {}) as Record<string, unknown>;
    const documents = [...existing, ...added];
    await prisma.demand.update({ where: { id }, data: { requirements: { ...prev, documents } as object } });
    return Response.json({ data: documents });
  } catch (error) {
    return errorResponse(error);
  }
}

async function DELETEHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    requireSuperAdmin(session);
    const { id } = await params;
    const fileId = new URL(request.url).searchParams.get("fileId") ?? "";
    const demand = await load(id, session);
    const existing = readDocuments(demand.requirements);
    if (!existing.some((d) => d.id === fileId)) throw new AppError("NOT_FOUND", "Document not found.", 404);
    const prev = (demand.requirements ?? {}) as Record<string, unknown>;
    const documents = existing.filter((d) => d.id !== fileId);
    await prisma.demand.update({ where: { id }, data: { requirements: { ...prev, documents } as object } });
    await removeStoredDocument(fileId);
    return Response.json({ data: documents });
  } catch (error) {
    return errorResponse(error);
  }
}
