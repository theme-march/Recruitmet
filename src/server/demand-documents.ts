import "server-only";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { privateStorage } from "@/server/storage";

export type DemandDocument = { id: string; name: string; mimeType: string; size: number };

export const MAX_DEMAND_DOCUMENTS = 10;
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

export function readDocuments(requirements: unknown): DemandDocument[] {
  const req = requirements && typeof requirements === "object" && !Array.isArray(requirements) ? (requirements as Record<string, unknown>) : {};
  return Array.isArray(req.documents) ? (req.documents as DemandDocument[]) : [];
}

/** Stores uploaded files privately and returns their metadata. Every file type/size is validated before anything is written. */
export async function storeDemandDocuments(files: File[], userId: string): Promise<DemandDocument[]> {
  const valid = files.filter((f) => f instanceof File && f.size > 0);
  for (const f of valid) {
    if (!ALLOWED.has(f.type)) throw new AppError("FILE_TYPE_INVALID", `"${f.name}": only PDF, Word, Excel and image (JPEG/PNG/WebP) files are allowed.`, 422);
    if (f.size > MAX_BYTES) throw new AppError("FILE_SIZE_INVALID", `"${f.name}" is larger than 10 MB.`, 422);
  }
  const out: DemandDocument[] = [];
  for (const f of valid) {
    const stored = await privateStorage().put({ bytes: new Uint8Array(await f.arrayBuffer()), originalName: f.name, mimeType: f.type });
    try {
      const obj = await prisma.storedObject.create({
        data: { ...stored, originalName: f.name, mimeType: f.type, scanStatus: "Pending", createdBy: userId },
      });
      out.push({ id: obj.id, name: f.name, mimeType: f.type, size: f.size });
    } catch (error) {
      await privateStorage().remove(stored.objectKey).catch(() => {});
      throw error;
    }
  }
  return out;
}

export async function removeStoredDocument(id: string) {
  const obj = await prisma.storedObject.findUnique({ where: { id } });
  if (!obj) return;
  await privateStorage().remove(obj.objectKey).catch(() => {});
  await prisma.storedObject.delete({ where: { id } }).catch(() => {});
}
