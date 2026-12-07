import { forgotSchema } from "@/features/auth/schemas";
import { createPasswordReset } from "@/features/auth/service";
import { errorResponse } from "@/lib/errors";
import { requestContext } from "@/lib/request-context";

export async function POST(request: Request) {
  try {
    const rawBody = await request.json();
    const { identity } = forgotSchema.parse(rawBody);
    const token = await createPasswordReset(identity, requestContext(request).ip);

    return Response.json({
      ok: true,
      message: "If the account exists, recovery instructions have been created.",
      ...(process.env.NODE_ENV !== "production" && token ? { developmentToken: token } : {}),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
