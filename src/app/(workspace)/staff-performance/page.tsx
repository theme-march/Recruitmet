import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";
import { StaffPerformancePanel } from "@/components/modules/staff-performance-panel";

export const metadata: Metadata = {
  title: "Staff Performance & Candidate Operations | Orbit Overseas",
  description: "Executive oversight of staff workload, candidate processing pipelines, cashier collections, and call metrics",
};

export default async function StaffPerformancePage() {
  const session = await getSession();
  if (!session) redirect("/login");

  if (toAppRole(session.user.role.name) !== "SUPER_ADMIN") {
    redirect("/dashboard");
  }

  return <StaffPerformancePanel />;
}
