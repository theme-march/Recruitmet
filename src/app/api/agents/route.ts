import { agentLoginDomain } from "@/lib/agent-login-domain";
import { withApiAccess } from "@/lib/api-access";
export const GET = withApiAccess("agents", GETHandler);
export const POST = withApiAccess("agents", POSTHandler);
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { toAppRole } from "@/lib/roles";
import { AppError, errorResponse } from "@/lib/errors";
import { getAgentsData } from "@/server/data/agents";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { requireSuperAdmin, requirePermission } from "@/lib/authorization";
import { assertPortalEmailAvailable } from "@/lib/agent-portal-account";
import { generateStrongPassword, withUniqueRetry } from "@/lib/id-generator";
import { nextAgentCode } from "@/lib/agent-code";
import { uploadAgentProfileImage } from "@/features/agents/profile-image";

const createAgentSchema = z.object({
  name: z.string().min(2, "Agent name is required"),
  contactPerson: z.string().optional(),
  phone: z.string().min(6, "Phone number is required"),
  email: z.string().email().optional().or(z.literal("")),
  address: z.string().optional(),
  country: z.string().optional(),
  status: z.enum(["Active", "Inactive", "Blocked"]).default("Active"),
  agreementKey: z.string().optional(),
  enablePortalLogin: z.boolean().optional(),
  portalEmail: z.string().email().optional().or(z.literal("")),
  portalPassword: z.string().min(10, "Portal password must be at least 10 characters").optional().or(z.literal("")),
});

async function GETHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    await requirePermission(session, "agents", "read");

    const roleName = session.user.role?.name || "";
    const appRole = toAppRole(roleName);
    const isSuperAdmin = appRole === "SUPER_ADMIN";
    const isProcessingOfficer = appRole === "PROCESSING_OFFICER";

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim().toLowerCase();
    const status = searchParams.get("status") || "All";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const pageSize = Math.min(200, Math.max(1, parseInt(searchParams.get("pageSize") || "50", 10) || 50));
    const all = searchParams.get("all") === "true" || searchParams.get("scope") === "all";

    const officerId = isSuperAdmin ? undefined : session.userId;
    const withCandidates = searchParams.get("candidates") === "1";
    const result = await getAgentsData({ q, status, page, pageSize, officerId, all, withCandidates });
    return NextResponse.json(result);
  } catch (error) {
    console.error("GET /api/agents error:", error);
    return errorResponse(error);
  }
}

async function POSTHandler(request: Request) {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    await requirePermission(session, "agents", "create");

    const contentType = request.headers.get("content-type") || "";
    let body: unknown;
    let profileImage: File | null = null;
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const rawPayload = form.get("payload");
      if (typeof rawPayload !== "string") throw new AppError("INVALID_BODY", "Agent details are required.", 422);
      try {
        body = JSON.parse(rawPayload);
      } catch {
        throw new AppError("INVALID_JSON", "Invalid agent details.", 422);
      }
      const selectedImage = form.get("profileImage");
      profileImage = selectedImage instanceof File ? selectedImage : null;
    } else {
      body = await request.json();
    }
    const input = createAgentSchema.parse(body);
    if (input.enablePortalLogin) requireSuperAdmin(session);

    const existing = await prisma.agent.findFirst({ where: { phone: input.phone.trim() } });
    if (existing) {
      throw new AppError("DUPLICATE_AGENT", `An agent with phone "${input.phone}" already exists (${existing.name}).`, 409);
    }

    const agent = await withUniqueRetry(async () => {
      const agentCode = nextAgentCode(await prisma.agent.findMany({ select: { code: true } }));
      if (input.enablePortalLogin) await assertPortalEmailAvailable(input.portalEmail || input.email || `${agentCode.toLowerCase()}@${await agentLoginDomain()}`);
      return prisma.agent.create({
        data: {
          code: agentCode,
          name: input.name.trim(),
          contactPerson: input.contactPerson?.trim() || null,
          phone: input.phone.trim(),
          email: input.email?.trim() || null,
          address: input.address?.trim() || null,
          country: input.country?.trim() || "Dhaka",
          status: input.status,
          commissionRule: { agentNotes: [], documents: [] },
          agreementKey: input.agreementKey?.trim() || `AGR-${agentCode}`,
        },
      });
    });
    const agentCode = agent.code;

    // Handle portal login user creation
    let portalUserCreated = false;
    let portalLoginEmail = "";
    let generatedPortalPassword: string | null = null;
    if (input.enablePortalLogin === true) {
      const loginEmail = (input.portalEmail || input.email || `${agentCode.toLowerCase()}@${await agentLoginDomain()}`).trim().toLowerCase();
      portalLoginEmail = loginEmail;
      const providedPassword = input.portalPassword?.trim();
      const rawPassword = providedPassword || generateStrongPassword();
      if (!providedPassword) generatedPortalPassword = rawPassword;
      const passwordHash = await bcrypt.hash(rawPassword, 10);
      // A leftover portal user of a deleted agent can still own "<code>_agent": never reuse a taken username.
      const baseUsername = `${agentCode.toLowerCase().replace(/[^a-z0-9]/g, "")}_agent`;
      let username = baseUsername;
      for (let attempt = 2; attempt < 50; attempt++) {
        const owner = await prisma.user.findUnique({ where: { username }, select: { email: true } });
        if (!owner || owner.email.toLowerCase() === loginEmail) break;
        username = `${baseUsername}${attempt}`;
      }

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

      try {
      await prisma.user.upsert({
        where: { email: loginEmail },
        update: {
          name: agent.name,
          username,
          ...(providedPassword ? { passwordHash } : {}),
          status: input.status === "Active" ? "ACTIVE" : "INACTIVE",
          roleId: agentRole.id,
          agentId: agent.id,
        },
        create: {
          name: agent.name,
          email: loginEmail,
          username,
          passwordHash,
          status: input.status === "Active" ? "ACTIVE" : "INACTIVE",
          roleId: agentRole.id,
          agentId: agent.id,
        },
      });
      } catch (portalError) {
        // Do not leave an agent without the login the form asked for.
        await prisma.agent.delete({ where: { id: agent.id } }).catch(() => {});
        throw portalError;
      }
      portalUserCreated = true;
    }

    let profileImageWarning: string | null = null;
    if (profileImage) {
      try {
        await uploadAgentProfileImage(agent.id, profileImage, session, "create");
      } catch (imageError) {
        profileImageWarning = imageError instanceof AppError
          ? imageError.message
          : "Profile image could not be saved.";
      }
    }

    // Log audit
    await prisma.auditLog.create({
      data: {
        userId: session.userId,
        role: session.user.role.name,
        module: "Agents",
        recordId: agent.id,
        action: "CREATE_AGENT",
        newValue: { name: agent.name, code: agent.code, phone: agent.phone, portalUserCreated, portalLoginEmail },
        correlationId: crypto.randomUUID(),
      },
    }).catch(() => {});

    revalidatePath("/agents");
    revalidatePath("/dashboard");

    return NextResponse.json(
      {
        ok: true,
        message: `Agent "${agent.name}" (${agent.code}) created successfully!${portalUserCreated ? ` Login Email: ${portalLoginEmail}` : ""}`,
        data: agent,
        portalLoginEmail: portalUserCreated ? portalLoginEmail : null,
        generatedPortalPassword,
        profileImageWarning,
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
