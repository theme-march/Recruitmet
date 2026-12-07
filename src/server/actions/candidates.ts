"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePermission, requireSuperAdmin, assertCanModifyRecord } from "@/lib/authorization";
import { getSession } from "@/lib/session";
import { RecordStatus } from "@prisma/client";
import { candidateCreateSchema } from "@/features/candidates/schemas";
import { createCandidate, assignCandidate } from "@/features/candidates/service";
import type { z } from "zod";
import type { ServerActionResult } from "./files";
import { safeActionError } from "./safe-error";

/**
 * Server Action: Register / Create a new candidate with verification
 */
export async function createCandidateAction(
  input: z.infer<typeof candidateCreateSchema>
): Promise<ServerActionResult<{ id: string; candidateNo: string }>> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Unauthorized. Please sign in." };
    }
    await requirePermission(session, "call-center", "create");

    const validated = candidateCreateSchema.parse(input);
    const candidate = await createCandidate(validated, session);

    revalidatePath("/candidates");
    revalidatePath("/dashboard");
    revalidatePath("/module/candidates/all-candidates");

    return {
      success: true,
      data: { id: candidate.id, candidateNo: candidate.candidateNo },
      message: `Candidate ${candidate.candidateNo} registered successfully.`,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to register candidate";
    return { success: false, error: message };
  }
}

/**
 * Server Action: Update Candidate basic status and notes
 */
export async function updateCandidateStatusAction(
  candidateId: string,
  status: string,
  note?: string
): Promise<ServerActionResult<{ id: string; status: string }>> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Unauthorized. Please sign in." };
    }
    await requirePermission(session, "call-center", "edit");

    if (!(Object.values(RecordStatus) as string[]).includes(status)) {
      return { success: false, error: "Invalid candidate status." };
    }

    const candidate = await prisma.candidate.findUnique({
      where: { id: candidateId },
    });

    if (!candidate) {
      return { success: false, error: "Candidate record not found." };
    }
    assertCanModifyRecord(session, candidate, "candidate");

    const updated = await prisma.candidate.update({
      where: { id: candidateId },
      data: {
        status: status as RecordStatus,
      },
    });

    revalidatePath("/candidates");
    revalidatePath("/dashboard");
    revalidatePath("/module/candidates/all-candidates");
    revalidatePath("/module/call-center/work-call-list");

    return {
      success: true,
      data: { id: updated.id, status: updated.status },
      message: `Candidate status updated to "${status}".`,
    };
  } catch (err: unknown) {
    return { success: false, error: safeActionError(err, "Failed to update candidate") };
  }
}

/**
 * Server Action: Assign candidate to Processing Manager and/or Accountant
 */
export async function assignCandidatePortfolioAction(input: {
  candidateId: string;
  assignedToId?: string | null;
  assignedAccountantId?: string | null;
  reason?: string;
}): Promise<ServerActionResult<{ id: string }>> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Unauthorized. Please sign in." };
    }

    const updated = await assignCandidate(input, session);

    revalidatePath("/candidates");
    revalidatePath("/dashboard");
    revalidatePath("/payment-collection");
    revalidatePath("/module/candidates/all-candidates");
    revalidatePath("/module/ksa/candidates-list");
    revalidatePath("/module/dubai/candidates-list");
    revalidatePath("/module/other-country/candidates-list");

    return {
      success: true,
      data: { id: updated.id },
      message: "Candidate portfolio successfully assigned.",
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to assign portfolio";
    return { success: false, error: message };
  }
}
