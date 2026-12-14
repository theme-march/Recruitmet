import "server-only";

import { cookies } from "next/headers";
import { AppError } from "@/lib/errors";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";

/** The signed-in staff member, for "My Profile". Everything here acts on their own account only. */
export async function requireOwnStaffAccount() {
  const session = await getSession();
  if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
  if (toAppRole(session.user.role.name) === "AGENT") {
    throw new AppError("FORBIDDEN", "Agent portal accounts are managed from the agent profile.", 403);
  }
  return session;
}

/** A Super Admin viewing as another user must not change that user's profile from here. */
export async function rejectImpersonation() {
  if ((await cookies()).get("orbit_impersonator")?.value) {
    throw new AppError("FORBIDDEN", "Return to your own account before changing a profile.", 403);
  }
}
