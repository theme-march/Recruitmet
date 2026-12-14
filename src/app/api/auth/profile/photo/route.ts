import { withApiAccess } from "@/lib/api-access";
import { prisma } from "@/lib/prisma";
import { AppError, errorResponse } from "@/lib/errors";
import { privateStorage } from "@/server/storage";
import {
  AGENT_PROFILE_IMAGE_MAX_BYTES as MAX_BYTES,
  detectAgentProfileImageMime as detectImageMime,
} from "@/features/agents/profile-image-validation";
import { rejectImpersonation, requireOwnStaffAccount } from "@/features/profile/service";

export const dynamic = "force-dynamic";
export const GET = withApiAccess("auth/profile/photo", GETHandler);
export const POST = withApiAccess("auth/profile/photo", POSTHandler);
export const DELETE = withApiAccess("auth/profile/photo", DELETEHandler);

/** `User.photo` holds the id of the private stored image. */
async function findPhoto(id: string | null) {
  return id ? prisma.storedObject.findUnique({ where: { id } }) : null;
}

async function discard(photo: { id: string; objectKey: string } | null) {
  if (!photo) return;
  await privateStorage().remove(photo.objectKey).catch(() => {});
  await prisma.storedObject.delete({ where: { id: photo.id } }).catch(() => {});
}

async function GETHandler() {
  try {
    const session = await requireOwnStaffAccount();
    const photo = await findPhoto(session.user.photo);
    if (!photo) throw new AppError("NOT_FOUND", "Profile photo not found.", 404);
    return new Response((await privateStorage().get(photo.objectKey)) as BodyInit, {
      headers: { "Content-Type": photo.mimeType, "Content-Disposition": "inline", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

async function POSTHandler(request: Request) {
  try {
    const session = await requireOwnStaffAccount();
    await rejectImpersonation();
    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) throw new AppError("FILE_REQUIRED", "Select a photo to upload.", 422);
    if (file.size < 1 || file.size > MAX_BYTES) throw new AppError("FILE_SIZE_INVALID", "Photo must be smaller than 3 MB.", 422);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mimeType = detectImageMime(bytes);
    if (!mimeType) throw new AppError("FILE_CONTENT_INVALID", "Only JPEG, PNG, and WebP images are allowed.", 422);

    const previous = await findPhoto(session.user.photo);
    const stored = await privateStorage().put({ bytes, originalName: file.name, mimeType });
    try {
      await prisma.$transaction(async (tx) => {
        const object = await tx.storedObject.create({
          data: { ...stored, originalName: file.name, mimeType, scanStatus: "Accepted", createdBy: session.userId },
        });
        await tx.user.update({ where: { id: session.userId }, data: { photo: object.id } });
      });
    } catch (error) {
      await privateStorage().remove(stored.objectKey).catch(() => {});
      throw error;
    }
    await discard(previous);
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

async function DELETEHandler() {
  try {
    const session = await requireOwnStaffAccount();
    await rejectImpersonation();
    const photo = await findPhoto(session.user.photo);
    await prisma.user.update({ where: { id: session.userId }, data: { photo: null } });
    await discard(photo);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
