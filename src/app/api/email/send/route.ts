import { z } from "zod";
import { withApiAccess } from "@/lib/api-access";
import { getSession } from "@/lib/session";
import { AppError, errorResponse } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { sendMailAsUser } from "@/lib/email-account";

const schema = z.object({
  to: z.array(z.string().trim().email().max(190)).min(1).max(10),
  subject: z.string().trim().min(1).max(200),
  text: z.string().trim().min(1).max(20_000),
  // Optional PDF (e.g. a money receipt), base64 encoded, max ~5 MB.
  attachment: z.object({ filename: z.string().trim().min(1).max(120).regex(/^[\w .#()\-]+\.pdf$/i, "Attachment must be a .pdf file."), data: z.string().max(7_000_000) }).optional(),
}).strict();

export const POST = withApiAccess("email/send", async (request: Request) => {
  try {
    const session = await getSession();
    if (!session) throw new AppError("UNAUTHORIZED", "Sign in is required.", 401);
    const input = schema.parse(await request.json());
    // The sender is always the signed-in user's own mailbox.
    let attachments: { filename: string; content: Buffer; contentType: string }[] | undefined;
    if (input.attachment) {
      const content = Buffer.from(input.attachment.data, "base64");
      if (content.length === 0 || content.length > 5 * 1024 * 1024 || content.subarray(0, 4).toString("latin1") !== "%PDF") throw new AppError("INVALID_ATTACHMENT", "The attachment must be a PDF under 5 MB.", 422);
      attachments = [{ filename: input.attachment.filename, content, contentType: "application/pdf" }];
    }
    await sendMailAsUser(session.userId, { to: input.to, subject: input.subject, text: input.text, attachments });
    await prisma.auditLog.create({ data: { userId: session.userId, role: session.user.role.name, module: "Email", recordId: session.userId, action: "SEND_EMAIL", newValue: { to: input.to, subject: input.subject, attachment: input.attachment?.filename ?? null }, correlationId: crypto.randomUUID() } });
    return Response.json({ ok: true });
  } catch (error) { return errorResponse(error); }
});
