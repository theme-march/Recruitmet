"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePermission, requireSuperAdmin } from "@/lib/authorization";
import { assertPortalEmailAvailable } from "@/lib/agent-portal-account";
import { getSession } from "@/lib/session";
import bcrypt from "bcryptjs";
import { generateStrongPassword, withUniqueRetry } from "@/lib/id-generator";
import { nextAgentCode } from "@/lib/agent-code";
import type { ServerActionResult } from "./files";

export type CreateAgentInput = {
  name: string;
  contactPerson?: string;
  phone: string;
  email?: string;
  address?: string;
  country?: string;
  status?: "Active" | "Inactive" | "Blocked";
  agreementKey?: string;
  enablePortalLogin?: boolean;
  portalEmail?: string;
  portalPassword?: string;
};

/**
 * Server Action: Create / Register a new channel agent partner
 */
export async function createAgentAction(
  input: CreateAgentInput
): Promise<ServerActionResult<{ id: string; code: string; name: string; generatedPortalPassword?: string }>> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Unauthorized. Please sign in." };
    }
    await requirePermission(session, "agents", "create");

    if (input.enablePortalLogin) requireSuperAdmin(session);
    if (!input.name || input.name.trim().length < 2) {
      return { success: false, error: "Agent name must be at least 2 characters." };
    }
    if (!input.phone || input.phone.trim().length < 6) {
      return { success: false, error: "A valid phone number is required." };
    }

    if (input.portalPassword?.trim() && input.portalPassword.trim().length < 10) {
      return { success: false, error: "Portal password must be at least 10 characters." };
    }

    if (input.enablePortalLogin && (input.portalEmail || input.email)) await assertPortalEmailAvailable(input.portalEmail || input.email!);
    const agent = await withUniqueRetry(async () => {
      const code = nextAgentCode(await prisma.agent.findMany({ select: { code: true } }));
      return prisma.agent.create({
      data: {
        code,
        name: input.name.trim(),
        contactPerson: input.contactPerson?.trim() || null,
        phone: input.phone.trim(),
        email: input.email?.trim() || null,
        address: input.address?.trim() || null,
        country: input.country?.trim() || "Dhaka",
        status: input.status || "Active",
        commissionRule: { agentNotes: [], documents: [] },
        agreementKey: input.agreementKey?.trim() || `AGR-${code}`,
      },
      });
    });
    const code = agent.code;
    let generatedPortalPassword: string | undefined;

    // Portal login provisioning
    if (input.enablePortalLogin) {
      const loginEmail = (input.portalEmail || input.email || "").trim().toLowerCase();
      if (loginEmail) {
        const providedPassword = input.portalPassword?.trim();
        const rawPassword = providedPassword || generateStrongPassword();
        if (!providedPassword) generatedPortalPassword = rawPassword;
        const passwordHash = await bcrypt.hash(rawPassword, 10);
        const username = `agt_${code.toLowerCase().replace(/[^a-z0-9]/g, "")}`;

        let agentRole = await prisma.role.findFirst({
          where: { OR: [{ name: "Agent Partner" }, { name: "Agent Portal" }, { name: "Agent" }] },
        });
        if (!agentRole) {
          agentRole = await prisma.role.create({
            data: {
              name: "Agent Partner",
              description: "Read-only access for agent partners to view their candidates and file processing status.",
            },
          });
        }

        await prisma.user.upsert({
          where: { email: loginEmail },
          update: {
            name: agent.name,
            username,
            ...(providedPassword ? { passwordHash } : {}),
            status: (input.status ?? "Active") === "Active" ? "ACTIVE" : "INACTIVE",
            roleId: agentRole.id,
            agentId: agent.id,
          },
          create: {
            name: agent.name,
            email: loginEmail,
            username,
            passwordHash,
            status: (input.status ?? "Active") === "Active" ? "ACTIVE" : "INACTIVE",
            roleId: agentRole.id,
            agentId: agent.id,
          },
        });
      }
    }

    // Revalidate paths
    revalidatePath("/agents");
    revalidatePath("/dashboard");
    revalidatePath("/module/agents/agent-directory");

    return {
      success: true,
      data: { id: agent.id, code: agent.code, name: agent.name, ...(generatedPortalPassword ? { generatedPortalPassword } : {}) },
      message: `Agent "${agent.name}" (${agent.code}) registered successfully.`,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create agent";
    return { success: false, error: message };
  }
}
