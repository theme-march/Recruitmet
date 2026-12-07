import "server-only";
import type { NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import { can, requirePermission, requireSuperAdmin, requireFilePermission } from "@/lib/authorization";
import { AppError, errorResponse } from "@/lib/errors";
import { canonicalModule, countryModule } from "@/lib/permission-policy";
import { prisma } from "@/lib/prisma";
import { toAppRole } from "@/lib/roles";

// Every operational route opts into this boundary; unknown routes fail closed.
// Existing service-level checks remain in place as defence in depth.
export function withApiAccess<C>(route: string, handler: (request: NextRequest, context: C) => Promise<Response>) {
  return async (request: NextRequest, context: C) => {
    try {
      await authorizeApi(route, request);
      let response = await handler(request, context);
      if (route === "nav-counts" && response.ok) {
        const session = await getSession();
        const body = await response.json();
        const entries = await Promise.all(Object.entries(body.data ?? {}).map(async ([key, value]) => [key, await can(session, key, "read") ? value : undefined] as const));
        response = Response.json({ data: Object.fromEntries(entries.filter(([, value]) => value !== undefined)) });
      }
      if (route === "countries" && request.method === "GET" && response.ok) {
        const session = await getSession();
        const body = await response.json();
        body.data = await Promise.all((body.data ?? []).map(async (country: Record<string, unknown>) => ({
          ...country,
          candidateCount: await can(session, countryModule(String(country.name)), "read") ? country.candidateCount : 0,
        })));
        response = Response.json(body);
      }
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    } catch (error) { return errorResponse(error); }
  };
}
/**
 * Prisma filter matching the processing files referred by an agent. Files store the agent as free text (code or name):
 * the unique code always matches, the name only when no other agent shares it (never loose/ambiguous name matching).
 */
export async function agentReferralWhere(agent: { id: string; name: string; code: string }) {
  const sameName = await prisma.agent.count({ where: { name: agent.name } });
  const keys = sameName === 1 ? [agent.code, agent.name] : [agent.code];
  return { OR: [{ agent: { in: keys } }, { candidate: { source: { in: keys } } }] };
}

export const MAX_JSON_BODY_BYTES = 2 * 1024 * 1024;

export async function authorizeApi(route: string, request: Request) {
  const session = await getSession();
  if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
  const superAdmin = toAppRole(session.user.role.name) === "SUPER_ADMIN";
  if (route === "admin/impersonate" && request.method === "DELETE") return;
  if (route.startsWith("admin/")) { requireSuperAdmin(session); return; }
  // Database backups contain every record (password hashes, passports, payments): Super Admin only, for every method.
  if (route.startsWith("settings/backup")) { requireSuperAdmin(session); return; }
  if (route.startsWith("auth/") || ["me", "nav-counts"].includes(route)) return;
  const url = new URL(request.url);
  const method = request.method;
  const reading = method === "GET" || method === "HEAD";
  // Personal notifications have recipient checks in the handler/service.
  if ((route === "notifications" && reading) || route === "notifications/[id]/read" || route === "notifications/read-all") return;
  // Lookup metadata; counts filtered in handler. Agents never reach this shortcut (price lists / company settings): they hit the lockdown below.
  if ((route === "countries" || route.startsWith("settings") || route === "country-packages") && reading && toAppRole(session.user.role.name) !== "AGENT") return;
  let body: Record<string, unknown> = {};
  // Handlers call request.json() whatever the Content-Type is, so the permission checks below must see the same
  // body: parse it for every non-form request (text/plain etc.), not only for application/json.
  const contentType = request.headers.get("content-type") ?? "";
  const isJson = contentType.includes("application/json");
  const isForm = contentType.includes("multipart/form-data") || contentType.includes("application/x-www-form-urlencoded");
  if (!reading && !isForm && (isJson || request.headers.get("content-length") !== "0")) {
    // Reject oversized bodies before cloning/parsing them.
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(declared) && declared > MAX_JSON_BODY_BYTES) throw new AppError("PAYLOAD_TOO_LARGE", "Request body is too large.", 413);
    try { body = await request.clone().json(); } catch { if (isJson) throw new AppError("INVALID_JSON", "Invalid request body.", 422); body = {}; }
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new AppError("INVALID_BODY", "Expected an object.", 422);
  }
  if (superAdmin) return;
  if (toAppRole(session.user.role.name) === "AGENT") {
    const pathSegments = url.pathname.split("/");
    const id = decodeURIComponent(pathSegments.at(-1) ?? "");
    const agentId = decodeURIComponent(pathSegments[3] ?? "");
    if ((route === "agents/[id]" || route === "agents/[id]/profile-image") && reading && session.user.agentId === agentId) return;
    if (route === "files/[id]" && reading && session.user.agentId) {
      const agent = await prisma.agent.findUnique({ where: { id: session.user.agentId }, select: { id: true, name: true, code: true } });
      if (agent && await prisma.processingFile.findFirst({ where: { AND: [{ OR: [{ id }, { fileNo: id }] }, await agentReferralWhere(agent)] }, select: { id: true } })) return;
    }
    throw new AppError("FORBIDDEN", "Agent portal access is limited to your own profile.", 403);
  }
  // Every staff member (agents already rejected above) manages and sends from their own mailbox; handlers scope by session user.
  if (route.startsWith("email/")) return;
  // Document downloads enforce their own rule in the service (Documents permission, or Office Operations viewing the scans of
  // candidates they created), so the generic module check must not turn that second case away first.
  if (route === "documents/versions/[id]/download" && reading) return;
  // Office Operations have no Files module, but may hand over (transfer) the candidate files they registered themselves.
  // Ownership is checked here; the transfer service applies the rest of the rules.
  if (route === "files" && method === "POST" && url.pathname.endsWith("/transfer") && toAppRole(session.user.role.name) === "CALL_CENTER") {
    const lookup = decodeURIComponent(url.pathname.split("/")[3] ?? "");
    const owned = await prisma.processingFile.findFirst({
      where: { OR: [{ id: lookup }, { fileNo: lookup }], candidate: { createdById: session.userId } },
      select: { id: true },
    });
    if (owned) return;
  }
  let action = reading ? "read" : method === "DELETE" ? "delete" : method === "POST" ? "create" : "edit";
  let module = "";
  const root = route.split("/")[0];
  const fixed: Record<string, string> = {
    agents: "agents", demands: "office-vendor", "countries": "country-setup", "country-packages": "country-setup", settings: "country-setup",
    "all-candidates": "call-center", candidates: "call-center", "candidate-options": "call-center", "work-categories": "call-center", "processing-officers": "call-center", "work-calls": "call-center", leads: "call-center", search: "call-center", "officer-dashboard": "call-center",
    transfers: "call-center",
    interviews: "registration", "interview-schedules": "registration",
    "payment-collection": "payment-collection", payments: "payment-collection",
    "passport-handover": "passport-handover",
    "embassy-submission": "embassy-submission", "expiry-tracker": "document",
    "dubai-documents": "document", documents: "document", tutorials: "tutorials",
    flights: "flights", notifications: "notifications", "master-data": "master-data", reports: "reports",
  };
  module = fixed[root] ?? "";
  if (root === "ksa" || root === "dubai") module = countryModule(url.searchParams.get("country") || (root === "ksa" ? "Saudi Arabia" : "Dubai"));
  if (route === "country-candidates") module = countryModule(url.searchParams.get("country") || "Saudi Arabia");
  if (route === "module-data") module = canonicalModule(url.searchParams.get("module") || "call-center");
  if (route === "export") { module = "call-center"; action = "export"; }
  if (root === "imports") { module = "call-center"; action = "import"; }
  if (route.includes("/convert")) {
    action = "edit";
    await requirePermission(session, "call-center", "create");
  }
  if (route.endsWith("/documents") && root === "demands") action = "edit";
  if (route.includes("/assessment") || route.includes("/flown") || route.includes("/resend")) action = "edit";
  if (route.includes("/flown")) action = "approve";
  if (route.includes("/follow-ups")) action = reading ? "read" : "edit";
  if (route.includes("/refunds")) action = "refund";
  if (route.includes("/verify")) action = "verify";
  if (route.includes("/download") || (root === "reports" && url.searchParams.get("format") && url.searchParams.get("format") !== "json")) action = "export";
  if (reading && url.searchParams.get("export") === "1") action = "export";
  if (route === "records") {
    module = canonicalModule(String(body.resource ?? ""));
    if (module === "files") {
      const data = body.data as Record<string, unknown> | undefined;
      if (data?.country) await requirePermission(session, countryModule(String(data.country)), "create");
    }
  }
  const intent = String(body.action ?? "");
  if (intent.startsWith("delete-")) action = "delete";
  if (intent.startsWith("create-") || intent.startsWith("add-") || intent.startsWith("upload-")) action = "create";
  if (root === "candidates" && route === "candidates/[id]/photo") {
    action = reading ? "read" : "edit";
  }
  if (root === "agents") {
    // Allow any authenticated user to read the agents list (needed for the
    // "Select Agent Partner" dropdown when creating candidates). Full agents
    // module permission is still required for writes / profile edits.
    if (route === "agents" && reading) {
      const canAgents = await can(session, "agents", "read");
      const canCallCenter = await can(session, "call-center", "read");
      if (canAgents || canCallCenter) return;
    }
    if (route === "agents/[id]/profile-image") action = "edit";
    if (body.enablePortalLogin === true || body.portalPassword || body.portalEmail) requireSuperAdmin(session);
    if (intent === "record-candidate-payment" || body.payoutAmount) await requirePermission(session, "payment-collection", "create");
    if (intent === "update-interview") await requirePermission(session, "registration", "edit");
    if (["link-candidate", "unlink-candidate"].includes(intent)) action = "assign";
  }
  if (root === "files") {
    if (route === "files") {
      module = "files";
      if (!reading && body.country) {
        await requireFilePermission(session, { country: String(body.country) }, "create");
        if (body.assignedToId !== undefined) await requireFilePermission(session, { country: String(body.country) }, "assign");
        return;
      }
    } else {
      const lookup = decodeURIComponent(url.pathname.split("/")[3]);
      const file = await prisma.processingFile.findFirst({ where: { OR: [{ id: lookup }, { fileNo: lookup }] }, select: { country: true } });
      if (route.endsWith("/hold") || route.endsWith("/return") || route.endsWith("/reprocess")) {
        await requirePermission(session, "exceptions", route.split("/").at(-1)!);
        action = "edit";
      }
      if (file) await requireFilePermission(session, file, action);
      else await requirePermission(session, "call-center", action);
      if (intent === "record-payment") await requirePermission(session, "payment-collection", "create");
      if (body.country) await requirePermission(session, countryModule(String(body.country)), "edit");
      if (body.assignedToId !== undefined) {
        if (file) await requireFilePermission(session, file, "assign"); else await requirePermission(session, "call-center", "assign");
      }
      return;
    }
  }
  if (root === "holds") { module = "exceptions"; action = "reprocess"; }
  if (route === "stage-records") {
    const form = await request.clone().formData();
    const lookup = String(form.get("fileLookup") ?? "");
    const file = await prisma.processingFile.findFirst({ where: { OR: [{ fileNo: lookup }, { candidate: { passportNo: lookup } }, { candidate: { phone: lookup } }, { candidate: { candidateNo: lookup } }] }, select: { country: true } });
    if (!file) throw new AppError("NOT_FOUND", "File not found.", 404);
    await requireFilePermission(session, file, "edit");
    const stage = String(form.get("stage") ?? "");
    if (/payment/i.test(stage)) await requirePermission(session, "payment-collection", "create");
    module = countryModule(file.country); action = "create";
  }
  if (root === "documents") {
    const allowed =
      (await can(session, "document", action)) ||
      (await can(session, "documents", action)) ||
      (await can(session, "files", "edit")) ||
      (await can(session, "call-center", "create"));
    if (allowed) return;
  }
  if (route === "ocr/workflow") {
    const form = await request.clone().formData();
    const file = await prisma.processingFile.findUnique({
      where: { id: String(form.get("fileId") || "") },
      select: { country: true },
    });
    if (!file) throw new AppError("NOT_FOUND", "Candidate file not found.", 404);
    await requireFilePermission(session, file, "edit");
    return;
  }
  if (!module) throw new AppError("FORBIDDEN", "This operation is not available to your role.", 403);
  // Office Operations hand a new candidate to a Processing Officer from the Create Candidate form; the route validates the officer itself.
  const frontDeskHandoff = module === "call-center" && toAppRole(session.user.role?.name || "") === "CALL_CENTER";
  if (body.assignedToId !== undefined && !frontDeskHandoff) await requirePermission(session, module, "assign");
  await requirePermission(session, module, action);
}
