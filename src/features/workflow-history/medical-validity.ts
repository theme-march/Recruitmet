import { Prisma } from "@prisma/client";
import { RECORD_STAGE } from "@/lib/workflow-history";

type DB = Prisma.TransactionClient;

/** Medical validity follows the MOFA: 90 days from the test while a MOFA is approved, otherwise 60. */
export async function syncMedicalValidity(db: DB, fileId: string) {
  const mofaRows = await db.mofaProcess.findMany({ where: { fileId }, select: { status: true } });
  const days = mofaRows.some((m) => /approved|done|complete|valid/i.test(m.status || "")) ? 90 : 60;
  const med = await db.medicalProcess.findFirst({ where: { fileId }, orderBy: { createdAt: "desc" }, select: { id: true, testDate: true } });
  if (!med?.testDate) return;
  const expiry = new Date(med.testDate.getTime() + days * 86400000);
  await db.medicalProcess.update({ where: { id: med.id }, data: { expiryDate: expiry } });

  // The Medical Records table reads the expiry from each stage-record snapshot, so keep those in step.
  const events = await db.workflowEvent.findMany({ where: { fileId, stage: RECORD_STAGE, status: { not: "Trash" } }, select: { id: true, data: true } });
  for (const event of events) {
    const data = event.data as Record<string, any> | null;
    if (!data || data.stageKey !== "MEDICAL" || !data.data) continue;
    const next = { ...data, data: { ...data.data, expiryDate: expiry.toISOString() } };
    if (next.data.formData && typeof next.data.formData === "object") next.data.formData = { ...next.data.formData, expiryDate: expiry.toISOString().slice(0, 10) };
    await db.workflowEvent.update({ where: { id: event.id }, data: { data: next as Prisma.InputJsonValue } });
  }
}
