import { withApiAccess } from "@/lib/api-access";
import { getSession } from "@/lib/session";
import { requireSuperAdmin } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { DEFAULT_INVOICE_SETTINGS } from "@/lib/invoice-settings";
import { invoiceSettingsSchema } from "@/lib/invoice-settings-schema";

export const GET = withApiAccess("settings/invoice", async () => {
  try {
    const row = await prisma.systemSetting.findUnique({ where: { group_key: { group: "INVOICE", key: "TEMPLATE" } } });
    const parsed = invoiceSettingsSchema.safeParse(row?.value);
    return Response.json({ data: parsed.success ? parsed.data : DEFAULT_INVOICE_SETTINGS });
  } catch (error) { return errorResponse(error); }
});
export const POST = withApiAccess("settings/invoice", async (request: Request) => {
  try {
    const session = await getSession();
    requireSuperAdmin(session);
    const parsed = invoiceSettingsSchema.safeParse(await request.json());
    if (!parsed.success) throw new AppError("VALIDATION_ERROR", parsed.error.issues[0]?.message || "Invalid invoice setup.", 422);
    await prisma.systemSetting.upsert({
      where: { group_key: { group: "INVOICE", key: "TEMPLATE" } },
      create: { group: "INVOICE", key: "TEMPLATE", value: parsed.data, sensitive: false, updatedBy: session.userId },
      update: { value: parsed.data, updatedBy: session.userId },
    });
    return Response.json({ data: parsed.data });
  } catch (error) { return errorResponse(error); }
});
