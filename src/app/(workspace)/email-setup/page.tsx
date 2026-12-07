import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";
import { EmailSetupPage } from "@/components/modules/email-setup-page";
export const metadata = { title: "Email Setup | Orbit Overseas" };
export default async function Page() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (toAppRole(session.user.role.name) === "AGENT") redirect("/dashboard");
  return <EmailSetupPage userName={session.user.name} />;
}
