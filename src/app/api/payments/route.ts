import { PaymentStatus } from "@prisma/client";
import { withApiAccess } from "@/lib/api-access";
import { paymentScope } from "@/lib/data-scope";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { can } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { parsePagination, pageResult } from "@/lib/pagination";
import { paymentCreateSchema } from "@/features/payments/schemas";
import { collectPayment } from "@/features/payments/service";

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    }
    if (!(await can(session, "accounts", "View"))) {
      throw new AppError("FORBIDDEN", "View permission is required.", 403);
    }

    const p = parsePagination(request.url);
    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    if (status && !Object.values(PaymentStatus).includes(status as PaymentStatus)) {
      throw new AppError("VALIDATION_ERROR", "Invalid payment status.", 422);
    }

    const where = {
      AND: [paymentScope(session)],
      ...(status ? { status: status as PaymentStatus } : {}),
      ...(p.q
        ? {
            OR: [
              { paymentNo: { contains: p.q } },
              { invoiceNo: { contains: p.q } },
              { file: { fileNo: { contains: p.q } } },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        skip: p.skip,
        take: p.take,
        orderBy: { createdAt: "desc" },
        include: {
          file: { select: { fileNo: true, country: true } },
          candidate: { select: { candidateNo: true, fullName: true } },
          receipts: true,
        },
      }),
      prisma.payment.count({ where }),
    ]);

    return Response.json(
      pageResult(
        data.map((x) => ({ ...x, amount: Number(x.amount), items: undefined })),
        total,
        p.page,
        p.pageSize
      )
    );
  } catch (error) {
    return errorResponse(error);
  }
}

async function POSTHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    }

    const idempotencyKey = request.headers.get("idempotency-key") || request.headers.get("x-idempotency-key") || "";
    const payment = await collectPayment(
      paymentCreateSchema.parse(await request.json()),
      idempotencyKey,
      session
    );

    return Response.json(
      { data: { id: payment.id, paymentNo: payment.paymentNo } },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET = withApiAccess("payments", GETHandler);
export const POST = withApiAccess("payments", POSTHandler);
