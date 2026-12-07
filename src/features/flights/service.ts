import "server-only";

import { prisma } from "@/lib/prisma";
import { can, officeScope } from "@/lib/authorization";
import { AppError } from "@/lib/errors";
import type { AwaitedSession } from "@/lib/types";

type Session = NonNullable<AwaitedSession>;

interface ScheduleFlightInput {
  flightNo: string;
  airline: string;
  pnr?: string;
  departureAt: Date;
  arrivalAt?: Date;
  departureAirport: string;
  destination: string;
  ticketFile?: string;
  passengers: {
    fileId: string;
    ticketNo?: string;
    baggage?: string;
  }[];
}

export async function scheduleFlight(input: ScheduleFlightInput, session: Session) {
  if (!(await can(session, "flights", "Add"))) {
    throw new AppError("FORBIDDEN", "Flight scheduling permission is required.", 403);
  }

  if (input.passengers.length < 1) {
    throw new AppError("PASSENGERS_REQUIRED", "Assign at least one ready passenger.", 422);
  }

  // Drop duplicate fileIds so a repeat doesn't look like a missing file.
  const seen = new Set<string>();
  input = { ...input, passengers: input.passengers.filter((x) => (seen.has(x.fileId) ? false : (seen.add(x.fileId), true))) };

  const files = await prisma.processingFile.findMany({
    where: { id: { in: input.passengers.map((x) => x.fileId) }, ...officeScope(session) },
    include: {
      documents: true,
      payments: true,
      visas: true,
      manpower: true,
    },
  });

  if (files.length !== input.passengers.length) {
    throw new AppError("FILE_NOT_FOUND", "One or more passenger files were not found.", 404);
  }

  for (const file of files) {
    if (!["Ready To Flight", "Flight"].includes(file.currentStage)) {
      throw new AppError("FILE_NOT_READY", `${file.fileNo} is not in the Ready To Flight queue.`, 409);
    }
    if (!file.documents.some((x) => x.status === "VERIFIED") || !file.payments.some((x) => x.status === "PAID")) {
      throw new AppError("READINESS_FAILED", `${file.fileNo} is missing verified documents or payment.`, 409);
    }
  }

  return prisma.$transaction(async (tx) => {
    const flight = await tx.flight.create({
      data: {
        flightNo: input.flightNo,
        airline: input.airline,
        pnr: input.pnr,
        departureAt: input.departureAt,
        arrivalAt: input.arrivalAt,
        departureAirport: input.departureAirport,
        destination: input.destination,
        ticketFile: input.ticketFile,
        status: "Scheduled",
        passengers: { create: input.passengers },
      },
    });

    for (const file of files) {
      await tx.notification.create({
        data: {
          recipient: file.assignedToId || session.userId,
          title: "Flight scheduled",
          message: `${file.fileNo} is scheduled on ${input.flightNo} at ${input.departureAt.toISOString()}.`,
          type: "Flight Reminder",
          priority: "High",
          status: "Scheduled",
          scheduledAt: new Date(input.departureAt.getTime() - 86400000),
          actionUrl: `/file/${file.id}`,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Flights",
        recordId: flight.id,
        action: "SCHEDULE",
        newValue: {
          flightNo: input.flightNo,
          passengers: input.passengers.length,
          departureAt: input.departureAt,
        },
        correlationId: crypto.randomUUID(),
      },
    });

    return flight;
  });
}

export async function markFlightFlown(flightId: string, session: Session) {
  if (!(await can(session, "flights", "Approve"))) {
    throw new AppError("FORBIDDEN", "Approve permission is required.", 403);
  }

  const flight = await prisma.flight.findUnique({
    where: { id: flightId },
    include: { passengers: true },
  });

  if (!flight) {
    throw new AppError("NOT_FOUND", "Flight not found.", 404);
  }
  // Re-running this would push every passenger file back to COMPLETED and duplicate the history.
  if (flight.status !== "Scheduled") {
    throw new AppError("CONFLICT", `Only a scheduled flight can be marked flown (current status: ${flight.status}).`, 409);
  }

  const inScope = await prisma.processingFile.count({
    where: { id: { in: flight.passengers.map((p) => p.fileId) }, ...officeScope(session) },
  });
  if (inScope !== new Set(flight.passengers.map((p) => p.fileId)).size) {
    throw new AppError("FORBIDDEN", "One or more passenger files are outside your data scope.", 403);
  }

  return prisma.$transaction(async (tx) => {
    await tx.flight.update({
      where: { id: flight.id },
      data: { status: "Flown" },
    });

    for (const passenger of flight.passengers) {
      await tx.flightPassenger.update({
        where: {
          flightId_fileId: { flightId: flight.id, fileId: passenger.fileId },
        },
        data: { flown: true },
      });

      const file = await tx.processingFile.findUniqueOrThrow({
        where: { id: passenger.fileId },
      });

      await tx.processingFile.update({
        where: { id: file.id },
        data: { currentStage: "Completed", status: "COMPLETED" },
      });

      await tx.fileStatusHistory.create({
        data: {
          fileId: file.id,
          previousStage: file.currentStage,
          newStage: "Completed",
          previousStatus: file.status,
          newStatus: "COMPLETED",
          reason: `Flown on ${flight.flightNo}`,
          actorId: session.userId,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Flights",
        recordId: flight.id,
        action: "MARK_FLOWN",
        newValue: { passengers: flight.passengers.length },
        correlationId: crypto.randomUUID(),
      },
    });

    return { passengers: flight.passengers.length };
  });
}
