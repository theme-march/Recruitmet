import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";
import { LoginLogPanel } from "@/components/modules/login-log-panel";

export const metadata: Metadata = {
  title: "Login Log | Orbit Overseas",
  description: "Who signed in, when, from where, and which attempts failed",
};

export default async function LoginLogPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (toAppRole(session.user.role.name) !== "SUPER_ADMIN") redirect("/dashboard");
  return <LoginLogPanel />;
}
