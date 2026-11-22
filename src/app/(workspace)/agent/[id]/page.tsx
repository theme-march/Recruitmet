import { can } from "@/lib/authorization";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { AgentProfileDetail } from "@/components/modules/agent-profile-detail";
import { toAppRole } from "@/lib/roles";
import { isAgentAssignedToOfficer } from "@/server/data/agents";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  return { title: "Agent Dossier | Orbit Overseas" };
}

export default async function AgentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const session = await getSession();
  if (!session) redirect("/login");

  const roleName = session.user.role?.name || "";
  const appRole = toAppRole(roleName);
  const isSuperAdmin = appRole === "SUPER_ADMIN";
  const isAccountant = appRole === "ACCOUNTS";
  const isProcessingOfficer = appRole === "PROCESSING_OFFICER";

  const hasAccess = isSuperAdmin || isProcessingOfficer || isAccountant || (await can(session, "agents", "read"));
  if (!hasAccess) redirect("/dashboard");

  const roleKey = toAppRole(session.user.role.name);

  // If the logged-in user is an Agent Partner, route them to their read-only portal
  if (roleKey === "AGENT") {
    redirect("/portal/agent");
  }

  const { id } = await params;

  // Processing Officer access check
  if (isProcessingOfficer) {
    const isAllowed = await isAgentAssignedToOfficer(session.userId, id);
    if (!isAllowed) {
      const canViewAllAgents = await can(session, "agents", "read");
      if (!canViewAllAgents) {
        redirect("/agents");
      }
    }
  }

  // Render Agent Management Dossier (view-only for Accounts and non-management roles)
  const isReadOnly = isAccountant || (!isSuperAdmin && !isProcessingOfficer);
  return <AgentProfileDetail id={id} isReadOnly={isReadOnly} />;
}
