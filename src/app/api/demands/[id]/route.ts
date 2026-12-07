import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("demands/[id]", GETHandler);
export const PATCH = withApiAccess("demands/[id]", PATCHHandler);
export const DELETE = withApiAccess("demands/[id]", DELETEHandler);
import { can, officeScope, requireSuperAdmin } from "@/lib/authorization";
import { randomUUID } from "node:crypto";
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";
import { syncDemandToCountryPackage, removeDemandCountryPackage } from "@/lib/country-package-sync";

async function GETHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const { id } = await params;
    const demand = await prisma.demand.findFirst({
      where: { id, company: officeScope(session) },
      include: {
        company: { include: { office: true } },
        processingFiles: { include: { candidate: true }, take: 10 },
      },
    });

    if (!demand) throw new AppError("NOT_FOUND", "Demand record not found.", 404);
    return Response.json({ data: demand });
  } catch (error) {
    return errorResponse(error);
  }
}

async function PATCHHandler(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    requireSuperAdmin(session);

    const { id } = await params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new AppError("BODY_INVALID", "A JSON object body is required.", 422);

    const existing = await prisma.demand.findFirst({ where: { id, company: officeScope(session) } });
    if (!existing) throw new AppError("NOT_FOUND", "Demand not found.", 404);

    if (body.country !== undefined && String(body.country).trim().toLowerCase() !== existing.country.toLowerCase()) {
      const activeCountries = await prisma.country.findMany({ where: { active: true }, select: { name: true } });
      if (!activeCountries.some((c) => c.name.toLowerCase() === String(body.country).trim().toLowerCase()))
        throw new AppError("COUNTRY_INACTIVE", "Select an active country from Country Setup.", 422);
    }

    const num = (key: string) => {
      if (body[key] === undefined) return undefined;
      const value = Number(body[key]);
      if (body[key] === null || body[key] === "" || !Number.isFinite(value) || value < 0)
        throw new AppError("NUMBER_INVALID", `${key} must be a valid non-negative number.`, 422);
      return value;
    };
    const visaQtyInput = num("visaQuantity");
    const saleQtyInput = num("saleVisaQuantity");
    const salaryInput = num("salary");
    const visaRateInput = num("visaRate");
    let deadlineInput: Date | null | undefined = undefined;
    if (body.deadline !== undefined) {
      if (body.deadline) {
        deadlineInput = new Date(body.deadline);
        if (Number.isNaN(deadlineInput.getTime())) throw new AppError("DEADLINE_INVALID", "Deadline must be a valid date.", 422);
      } else deadlineInput = null;
    }
    const knownStatuses = ["Draft", "Approved", "Active", "Completed", "Expired", "On Hold"];
    if (body.status && !knownStatuses.includes(String(body.status)))
      throw new AppError("STATUS_INVALID", `status must be one of: ${knownStatuses.join(", ")}.`, 422);

    const prevReq = (existing.requirements ?? {}) as Record<string, unknown>;
    const updatedSaleQty = saleQtyInput !== undefined ? saleQtyInput : Number(prevReq.saleVisaQuantity ?? 0);
    const updatedVisaQty = visaQtyInput !== undefined ? visaQtyInput : (existing.visaQuantity ?? existing.quantity);
    if ((saleQtyInput !== undefined || visaQtyInput !== undefined) && updatedSaleQty > updatedVisaQty)
      throw new AppError("QUANTITY_INVALID", "Assigned quantity cannot exceed visa quantity.", 422);

    // Visa quota / deadline no longer drive status: keep what the user chose.
    const finalStatus = body.status ? String(body.status) : existing.status;

    let companyIdToUpdate: string | undefined = undefined;
    if (body.companyName && typeof body.companyName === "string" && body.companyName.trim()) {
      const cName = body.companyName.trim();
      let matchedComp = await prisma.company.findFirst({
        where: { AND: [{ name: cName }, officeScope(session)] },
      });
      if (!matchedComp) {
        matchedComp = await prisma.company.create({
          data: {
            code: `CMP-${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`,
            name: cName,
            country: body.country ? String(body.country).trim() : existing.country,
            officeId: session.user.officeId ?? null,
          },
        });
      }
      companyIdToUpdate = matchedComp.id;
    }

    const updated = await prisma.demand.update({
      where: { id },
      data: {
        companyId: companyIdToUpdate,
        country: body.country !== undefined ? String(body.country).trim() : undefined,
        profession: body.profession !== undefined ? body.profession : undefined,
        visaQuantity: visaQtyInput,
        // Keep the legacy quantity column in step with the visa quantity.
        quantity: visaQtyInput,
        assignedQuantity: updatedSaleQty,
        salary: salaryInput,
        visaRate: visaRateInput,
        deadline: deadlineInput,
        status: finalStatus,
        requirements: {
          ...prevReq,
          workHour: body.workHour !== undefined ? body.workHour : prevReq.workHour,
          workLocation: body.workLocation !== undefined ? body.workLocation : prevReq.workLocation,
          saleVisaQuantity: updatedSaleQty,
          note: body.note !== undefined ? body.note : prevReq.note,
        },
      },
    });

    // Auto-sync updated demand to its specific country's packages & pricing
    await syncDemandToCountryPackage(id);

    return Response.json({ ok: true, data: updated, message: "Demand updated successfully!" });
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
    const existing = await prisma.demand.findFirst({ where: { id, company: officeScope(session) } });
    if (!existing) throw new AppError("NOT_FOUND", "Demand not found.", 404);
    const linkedFiles = await prisma.processingFile.count({ where: { demandId: id } });
    if (linkedFiles > 0)
      throw new AppError("DEMAND_IN_USE", `This work category is linked to ${linkedFiles} candidate file(s) and cannot be deleted.`, 409);
    // Delete the demand first so an FK failure cannot orphan it from its country package.
    await prisma.$transaction(async (tx) => {
      await tx.demand.delete({ where: { id } });
      await removeDemandCountryPackage(existing.demandNo, tx);
    });

    return Response.json({ ok: true, message: "Demand deleted successfully!" });
  } catch (error) {
    return errorResponse(error);
  }
}
