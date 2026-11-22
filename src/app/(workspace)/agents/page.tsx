import { can } from "@/lib/authorization";
import { toAppRole } from "@/lib/roles";
import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getAgentsData } from "@/server/data/agents";
import { AgentsPage } from "@/components/modules/agents-page";
import AgentsLoading from "./loading";

export const metadata: Metadata = {
  title: "Agent Network & Partners | Orbit Overseas",
  description: "Manage channel agents, candidate referrals, and sub-agency performance",
};

async function AgentsDataLoader({ sessionPromise }: { sessionPromise: ReturnType<typeof getSession> }) {
  const session = await sessionPromise;
  if (!session) redirect("/login");

  const roleName = session.user.role?.name || "";
  const appRole = toAppRole(roleName);
  const isSuperAdmin = appRole === "SUPER_ADMIN";
  const isProcessingOfficer = appRole === "PROCESSING_OFFICER";

  const hasAccess = isSuperAdmin || isProcessingOfficer || (await can(session, "agents", "read"));
  if (!hasAccess) redirect("/dashboard");

  const officerId = isSuperAdmin ? undefined : session.userId;
  const initialData = await getAgentsData({ page: 1, pageSize: 50, officerId });
  return <AgentsPage initialData={initialData} />;
}

export default async function AgentsRoutePage() {
  await connection();
  const sessionPromise = getSession();

  return (
    <Suspense fallback={<AgentsLoading />}>
      <AgentsDataLoader sessionPromise={sessionPromise} />
    </Suspense>
  );
}
