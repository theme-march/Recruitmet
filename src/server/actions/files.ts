"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireFilePermission, requirePermission, assertCanModifyRecord, officeScope, processingFileDeskScope } from "@/lib/authorization";
import { getWorkflow } from "@/features/workflow/service";
import { HOLD_STATUS_ACTIVE, HOLD_STATUS_RELEASED, HOLD_TYPE, HOLD_TYPE_VARIANTS, ACTIVE_HOLD_STATUS_VARIANTS } from "@/features/exceptions/constants";
import { safeActionError } from "./safe-error";
import { getSession } from "@/lib/session";
import { RecordStatus } from "@prisma/client";
import { claimFile, transferFile } from "@/features/files/service";

export type ServerActionResult<T = unknown> =
  | { success: true; data: T; message?: string }
  | { success: false; error: string };

/** Loads a file only if it is inside the caller's office / desk scope. */
async function findScopedFile(session: NonNullable<Awaited<ReturnType<typeof getSession>>>, fileId: string) {
  return prisma.processingFile.findFirst({
    where: { AND: [{ id: fileId }, officeScope(session), processingFileDeskScope(session)] },
  });
}

/**
 * Server Action: Update processing stage for a candidate file.
 * Next.js App Router idiomatic mutation with automatic cache revalidation.
 */
export async function updateFileStageAction(
  fileId: string,
  newStage: string,
  note?: string
): Promise<ServerActionResult<{ id: string; stage: string }>> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Unauthorized. Please sign in." };
    }

    const file = await findScopedFile(session, fileId);

    if (!file) {
      return { success: false, error: "Candidate file record not found." };
    }
    await requireFilePermission(session, file, "edit");
    assertCanModifyRecord(session, file, "candidate file");

    newStage = (newStage ?? "").trim();
    if (!newStage) {
      return { success: false, error: "A target stage is required." };
    }
    if (newStage !== file.currentStage) {
      const workflow = await getWorkflow(file.country);
      if (!workflow.workflow.some((stage) => stage.name === newStage)) {
        return { success: false, error: "The selected stage is not part of this country's workflow." };
      }
    }

    const previousStage = file.currentStage;
    const currentStatus = file.status as RecordStatus;

    const updatedFile = await prisma.processingFile.update({
      where: { id: fileId },
      data: {
        currentStage: newStage,
        statusHistory: {
          create: {
            previousStage,
            newStage,
            previousStatus: currentStatus,
            newStatus: currentStatus,
            reason: note || `Stage progressed to ${newStage}`,
            actorId: session.userId,
          },
        },
      },
    });

    // Next.js automatic path revalidation
    revalidatePath(`/file/${fileId}`);
    revalidatePath("/candidates");
    revalidatePath("/dashboard");
    revalidatePath("/module/ksa/candidates-list");
    revalidatePath("/module/dubai/candidates-list");

    return {
      success: true,
      data: { id: updatedFile.id, stage: updatedFile.currentStage },
      message: `File stage successfully updated to "${newStage}".`,
    };
  } catch (err: unknown) {
    return { success: false, error: safeActionError(err, "Failed to update file stage") };
  }
}

/**
 * Server Action: Place a candidate file on hold.
 */
export async function holdFileAction(
  fileId: string,
  reason: string,
  note?: string,
  expectedRelease?: string
): Promise<ServerActionResult<{ id: string }>> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Unauthorized. Please sign in." };
    }

    const file = await findScopedFile(session, fileId);
    if (!file) {
      return { success: false, error: "Candidate file not found." };
    }
    await requireFilePermission(session, file, "edit");
    assertCanModifyRecord(session, file, "candidate file");

    await requirePermission(session, "exceptions", "hold");
    if (file.status === "HOLD") {
      return { success: false, error: "This file is already on hold." };
    }
    if (["RETURNED", "EXPIRED", "CANCELLED", "ARCHIVED"].includes(file.status)) {
      return { success: false, error: "This file cannot be placed on hold in its current status." };
    }
    await prisma.$transaction(async (tx) => {
      await tx.holdReturn.create({
        data: {
          fileId,
          type: HOLD_TYPE,
          previousStage: file.currentStage || "Passport Entry",
          reason,
          note: note || "Candidate file placed on hold",
          status: HOLD_STATUS_ACTIVE,
          owner: session.userId,
          expectedRelease: expectedRelease ? new Date(expectedRelease) : undefined,
        },
      });
      await tx.processingFile.update({
        where: { id: fileId },
        data: { status: "HOLD" },
      });
    });

    revalidatePath(`/file/${fileId}`);
    revalidatePath("/dashboard");

    return {
      success: true,
      data: { id: fileId },
      message: "Candidate file placed on HOLD successfully.",
    };
  } catch (err: unknown) {
    return { success: false, error: safeActionError(err, "Failed to place file on hold") };
  }
}

/**
 * Server Action: Release a candidate file from hold.
 */
export async function releaseHoldAction(
  fileId: string,
  reason?: string
): Promise<ServerActionResult<{ id: string }>> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Unauthorized. Please sign in." };
    }

    const file = await findScopedFile(session, fileId);
    if (!file) {
      return { success: false, error: "Candidate file not found." };
    }
    await requireFilePermission(session, file, "edit");
    assertCanModifyRecord(session, file, "candidate file");

    await requirePermission(session, "exceptions", "reprocess");
    await prisma.$transaction(async (tx) => {
      await tx.holdReturn.updateMany({
        where: { fileId, type: { in: HOLD_TYPE_VARIANTS }, status: { in: ACTIVE_HOLD_STATUS_VARIANTS } },
        data: { status: HOLD_STATUS_RELEASED },
      });
      // Only restore files that are actually on hold; never touch COMPLETED/RETURNED/etc.
      if (file.status === "HOLD") {
        await tx.processingFile.update({
          where: { id: fileId },
          data: { status: "ACTIVE" },
        });
      }
    });

    revalidatePath(`/file/${fileId}`);
    revalidatePath("/candidates");
    revalidatePath("/dashboard");

    return {
      success: true,
      data: { id: fileId },
      message: "Candidate file released from HOLD successfully.",
    };
  } catch (err: unknown) {
    return { success: false, error: safeActionError(err, "Failed to release file from hold") };
  }
}

/**
 * Server Action: Claim an unassigned file from the pool to the current officer's desk.
 */
export async function claimFileAction(
  fileId: string
): Promise<ServerActionResult<{ id: string; fileNo: string }>> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Unauthorized. Please sign in." };
    }

    const updated = await claimFile(fileId, session);

    revalidatePath("/candidates");
    revalidatePath("/dashboard");
    revalidatePath("/country-pipeline");
    revalidatePath("/module/ksa/candidates-list");
    revalidatePath("/module/dubai/candidates-list");
    revalidatePath(`/file/${fileId}`);

    return {
      success: true,
      data: { id: updated.id, fileNo: updated.fileNo },
      message: `File ${updated.fileNo} has been assigned to your desk successfully.`,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to claim file";
    return { success: false, error: message };
  }
}

/**
 * Server Action: Transfer / Handover a file to a colleague.
 */
export async function transferFileAction(
  fileId: string,
  targetOfficerId: string,
  reason: string
): Promise<ServerActionResult<{ id: string; fileNo: string }>> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Unauthorized. Please sign in." };
    }

    const updated = await transferFile(fileId, targetOfficerId, reason, session);

    revalidatePath("/candidates");
    revalidatePath("/dashboard");
    revalidatePath("/country-pipeline");
    revalidatePath("/module/ksa/candidates-list");
    revalidatePath("/module/dubai/candidates-list");
    revalidatePath(`/file/${fileId}`);

    return {
      success: true,
      data: { id: updated.id, fileNo: updated.fileNo },
      message: `File ${updated.fileNo} transferred successfully.`,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to transfer file";
    return { success: false, error: message };
  }
}
