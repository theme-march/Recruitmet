import { withApiAccess } from "@/lib/api-access";
import { getSession } from "@/lib/session";
import { AppError, errorResponse } from "@/lib/errors";
import { deleteEmailAccount, emailAccountSchema, getPublicEmailAccount, saveEmailAccount } from "@/lib/email-account";

// Always scoped to the signed-in user: there is deliberately no userId parameter.
async function requireUser() {
  const session = await getSession();
  if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
  return session.userId;
}
export const GET = withApiAccess("email/settings", async () => {
  try { return Response.json({ data: await getPublicEmailAccount(await requireUser()) }); } catch (error) { return errorResponse(error); }
});
export const POST = withApiAccess("email/settings", async (request: Request) => {
  try {
    const userId = await requireUser();
    await saveEmailAccount(userId, emailAccountSchema.parse(await request.json()));
    return Response.json({ data: await getPublicEmailAccount(userId) });
  } catch (error) { return errorResponse(error); }
});
export const DELETE = withApiAccess("email/settings", async () => {
  try { await deleteEmailAccount(await requireUser()); return Response.json({ ok: true }); } catch (error) { return errorResponse(error); }
});
