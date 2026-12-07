import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { requireSuperAdmin } from "@/lib/authorization";
import { toAppRole } from "@/lib/roles";
import { InvoiceSetupPage } from "@/components/modules/invoice-setup-page";
export const metadata = { title: "Invoice Setup | Orbit Overseas" };
export default async function Page() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (toAppRole(session.user.role.name) !== "SUPER_ADMIN") redirect("/dashboard");
  requireSuperAdmin(session);
  return <InvoiceSetupPage />;
}
