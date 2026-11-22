import "server-only";

import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/authorization";
import { toAppRole } from "@/lib/roles";
import type { AwaitedSession } from "@/lib/types";
import { isTerminalStatus, unmetRequirements } from "./rules";
import { countryModule } from "@/lib/permission-policy";

type Session = NonNullable<AwaitedSession>;

export async function getWorkflow(countryName: string) {
  const include = {
    workflow: {
      where: { active: true },
      orderBy: { sortOrder: "asc" as const },
      include: { requirements: true },
    },
  };

  const country =
    (await prisma.country.findFirst({
      where: {
        OR: [{ name: countryName }, { workflowType: countryName.toUpperCase() }],
        active: true,
      },
      include,
    })) ??
    (await prisma.country.findFirst({
      where: { workflowType: "CONFIGURABLE", active: true },
      include,
    }));

  if (!country) {
    throw new AppError(
      "WORKFLOW_NOT_CONFIGURED",
      `No active workflow is configured for ${countryName}.`,
      409
    );
  }

  return country;
}

export async function transitionFile(input: {
  fileId: string;
  targetStage: string;
  reason: string;
  session: Session;
}) {
  const file = await prisma.processingFile.findUnique({
    where: { id: input.fileId },
    include: { documents: true, payments: true },
  });

  if (!file) {
    throw new AppError("NOT_FOUND", "File not found.", 404);
  }

  // Strict ownership check: prevent other officers from transitioning another officer's file
  const isSuperAdminUser = toAppRole(input.session.user.role.name) === "SUPER_ADMIN";
  if (!isSuperAdminUser && file.assignedToId && file.assignedToId !== input.session.userId) {
    throw new AppError(
      "FORBIDDEN",
      "Access Denied: This file is currently assigned to another officer. Only the assigned officer or Super Administrator can transition stages.",
      403
    );
  }

  if (isTerminalStatus(file.status)) {
    throw new AppError("TERMINAL_FILE", "Terminal files require an approved re-process action.", 409);
  }

  const workflow = await getWorkflow(file.country);
  const current = workflow.workflow.find((x) => x.name === file.currentStage);
  const target = workflow.workflow.find((x) => x.name === input.targetStage);

  if (!current || !target) {
    throw new AppError("WORKFLOW_STAGE_INVALID", "Current or target stage is not configured.", 409);
  }

  const allowed = await prisma.workflowTransition.findUnique({
    where: {
      fromStageId_toStageId: {
        fromStageId: current.id,
        toStageId: target.id,
      },
    },
  });

  if (!allowed?.active) {
    throw new AppError("TRANSITION_NOT_ALLOWED", "This stage transition is not allowed.", 409);
  }

  const action = allowed.approval ? "Approve" : "Edit";
  if (!(await can(input.session, countryModule(file.country), action))) {
    throw new AppError("FORBIDDEN", `The ${action} permission is required.`, 403);
  }

  const missing = unmetRequirements(target.requirements, {
    verifiedDocuments: file.documents.filter((x) => x.status === "VERIFIED").length,
    paidPayments: file.payments.filter((x) => x.status === "PAID").length,
    approvals: allowed.approval ? 1 : 0,
  });

  if (missing.length) {
    throw new AppError("WORKFLOW_PREREQUISITE_FAILED", `Missing requirements: ${missing.join(", ")}.`, 409);
  }

  return prisma.$transaction(async (tx) => {
    const newStatus = target.terminal ? "COMPLETED" : "ACTIVE";
    const updated = await tx.processingFile.update({
      where: { id: file.id },
      data: { currentStage: target.name, status: newStatus },
    });

    await tx.fileStatusHistory.create({
      data: {
        fileId: file.id,
        previousStage: file.currentStage,
        newStage: target.name,
        previousStatus: file.status,
        newStatus,
        reason: input.reason,
        actorId: input.session.userId,
      },
    });

    await tx.workflowEvent.create({
      data: {
        fileId: file.id,
        stage: target.name,
        status: target.terminal ? "Completed" : "In Progress",
        completedBy: input.session.user.name,
        completedAt: new Date(),
        data: { reason: input.reason },
      },
    });

    await tx.activityLog.create({
      data: {
        userId: input.session.userId,
        module: "File Workflow",
        recordId: file.id,
        action: "STAGE_CHANGE",
        summary: `${file.currentStage} to ${target.name}`,
        metadata: { reason: input.reason },
      },
    });

    await tx.auditLog.create({
      data: {
        userId: input.session.userId,
        role: input.session.user.role.name,
        module: "File Workflow",
        recordId: file.id,
        action: "STAGE_CHANGE",
        oldValue: { stage: file.currentStage, status: file.status },
        newValue: { stage: target.name, status: newStatus },
        reason: input.reason,
        correlationId: crypto.randomUUID(),
      },
    });

    await tx.notification.create({
      data: {
        recipient: input.session.userId,
        title: `File moved to ${target.name}`,
        message: `${file.fileNo} advanced from ${file.currentStage} to ${target.name}.`,
        type: "Workflow",
        priority: "Normal",
        channel: "In-app",
        status: "Sent",
        sentAt: new Date(),
        actionUrl: `/file/${file.id}`,
      },
    });

    return updated;
  });
}
