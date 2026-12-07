import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("country-packages", GETHandler);
export const POST = withApiAccess("country-packages", POSTHandler);
export const PATCH = withApiAccess("country-packages", PATCHHandler);
export const DELETE = withApiAccess("country-packages", DELETEHandler);

import { z } from "zod";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { AppError, errorResponse } from "@/lib/errors";
import { matchesCountry } from "@/lib/country-package-sync";

const priceSchema = z.coerce.number().finite().min(0);
const createSchema = z.object({
  countryId: z.string().trim().min(1),
  name: z.string().trim().min(1).max(150),
  price: priceSchema,
  description: z.string().max(1000).nullish(),
  isDefault: z.boolean().optional(),
});
const updateSchema = z.object({
  id: z.string().trim().min(1),
  name: z.string().trim().min(1).max(150).optional(),
  price: priceSchema.optional(),
  description: z.string().max(1000).nullish(),
  isDefault: z.boolean().optional(),
  active: z.boolean().optional(),
});

async function GETHandler(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const countryId = searchParams.get("countryId")?.trim();
    const countryName = searchParams.get("country")?.trim();

    let targetCountry: any = null;
    let whereClause: any = { active: true };

    if (countryId) {
      targetCountry = await prisma.country.findUnique({ where: { id: countryId } });
      if (targetCountry) {
        whereClause.countryId = targetCountry.id;
      } else {
        whereClause.countryId = countryId;
      }
    } else if (countryName) {
      const allCountries = await prisma.country.findMany();
      targetCountry = allCountries.find((c) => matchesCountry(c.name, c.code, countryName)) || null;
      if (targetCountry) {
        whereClause.countryId = targetCountry.id;
      }
    }

    // If a specific country is requested, fetch and sync its active demands
    let matchedDemands: any[] = [];
    if (targetCountry) {
      const allDemands = await prisma.demand.findMany({
        where: {
          status: { notIn: ["Closed", "Completed", "Expired", "Cancelled"] },
        },
        include: { company: true },
        orderBy: { createdAt: "desc" },
      });

      matchedDemands = allDemands.filter((d) =>
        matchesCountry(targetCountry.name, targetCountry.code, d.country)
      );
      // Read-only: packages are synced by the demand create/update paths.
    }

    const packages = await prisma.countryPackage.findMany({
      where: whereClause,
      include: {
        country: {
          select: { id: true, name: true, code: true, flag: true, currency: true },
        },
      },
      orderBy: [{ isDefault: "desc" }, { price: "asc" }],
    });

    return NextResponse.json({
      success: true,
      data: packages.map((p) => ({
        id: p.id,
        countryId: p.countryId,
        countryName: p.country?.name,
        countryCode: p.country?.code,
        name: p.name,
        price: Number(p.price),
        description: p.description,
        isDefault: p.isDefault,
        active: p.active,
        createdAt: p.createdAt.toISOString(),
      })),
      demands: matchedDemands.map((d) => ({
        id: d.id,
        demandNo: d.demandNo,
        title: d.title || `${d.company?.name || "Company"} ${d.profession || "Work Demand"}`,
        profession: d.profession,
        company: d.company?.name || "Company",
        country: d.country,
        visaRate: Number(d.visaRate || 0),
        status: d.status,
      })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

async function POSTHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const { countryId, name, price: numPrice, description, isDefault } = createSchema.parse(await request.json());
    if (!(await prisma.country.findUnique({ where: { id: countryId }, select: { id: true } }))) {
      throw new AppError("VALIDATION_ERROR", "Country not found.", 422);
    }

    const newPkg = await prisma.$transaction(async (tx) => {
      // If marked as default, unset other defaults for this country
      if (isDefault) {
        await tx.countryPackage.updateMany({ where: { countryId }, data: { isDefault: false } });
      }
      return tx.countryPackage.create({
        data: {
          countryId,
          name,
          price: numPrice,
          description: description?.trim() || null,
          isDefault: Boolean(isDefault),
          active: true,
        },
      });
    });

    return NextResponse.json({
      success: true,
      data: {
        ...newPkg,
        price: Number(newPkg.price),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

async function PATCHHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const { id, name, price, description, isDefault, active } = updateSchema.parse(await request.json());

    const existing = await prisma.countryPackage.findUnique({ where: { id } });
    if (!existing) throw new AppError("NOT_FOUND", "Package not found.", 404);

    const updated = await prisma.$transaction(async (tx) => {
      if (isDefault) {
        await tx.countryPackage.updateMany({ where: { countryId: existing.countryId }, data: { isDefault: false } });
      }
      return tx.countryPackage.update({
        where: { id },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(price !== undefined ? { price } : {}),
          ...(description !== undefined ? { description: description?.trim() || null } : {}),
          ...(isDefault !== undefined ? { isDefault } : {}),
          ...(active !== undefined ? { active } : {}),
        },
      });
    });

    return NextResponse.json({
      success: true,
      data: {
        ...updated,
        price: Number(updated.price),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

async function DELETEHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) throw new AppError("VALIDATION_ERROR", "Package ID is required.", 422);

    await prisma.countryPackage.delete({ where: { id } });

    return NextResponse.json({ success: true, message: "Package deleted successfully." });
  } catch (error) {
    return errorResponse(error);
  }
}
