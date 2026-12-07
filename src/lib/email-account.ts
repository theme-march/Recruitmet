import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import net from "node:net";
import nodemailer from "nodemailer";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

/**
 * Per-user SMTP accounts. Every account is stored under the owner's user id and is only ever read
 * with the id from the signed-in session — nobody (not even a Super Admin) can send through another
 * user's mailbox. The SMTP password is AES-256-GCM encrypted and never returned to the browser.
 */
const GROUP = "EMAIL_ACCOUNT";
const ALLOWED_PORTS = [25, 465, 587, 2525];

export const emailAccountSchema = z.object({
  status: z.enum(["ACTIVE", "INACTIVE"]),
  host: z.string().trim().min(3).max(190),
  port: z.coerce.number().int().refine(p => ALLOWED_PORTS.includes(p), "Use port 465, 587, 2525 or 25."),
  secure: z.boolean(),
  username: z.string().trim().min(1).max(190),
  // Blank on update = keep the saved password.
  password: z.string().max(300).optional().default(""),
  fromName: z.string().trim().min(1).max(100),
  fromEmail: z.string().trim().email().max(190),
  replyTo: z.string().trim().email().max(190).or(z.literal("")),
}).strict();
export type EmailAccountInput = z.infer<typeof emailAccountSchema>;

type Stored = Omit<EmailAccountInput, "password"> & { passwordEnc: string };

function key() {
  const secret = process.env.AUTH_SECRET;
  if (!secret && process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET is required to encrypt email account credentials.");
  return createHash("sha256").update(`email-account:${secret || "unsafe-development-secret"}`).digest();
}
function encrypt(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(b => b.toString("base64")).join(".");
}
function decrypt(payload: string) {
  const [iv, tag, data] = payload.split(".").map(part => Buffer.from(part, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

function isPrivateIPv4(address: string) {
  const [a, b, c] = address.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}
function isPrivateAddress(address: string): boolean {
  if (net.isIPv4(address)) return isPrivateIPv4(address);
  if (!net.isIPv6(address)) return true;
  const lower = address.toLowerCase().split("%")[0];
  // IPv4-mapped / compatible / NAT64 forms: ::ffff:a.b.c.d, ::ffff:7f00:1, 64:ff9b::a.b.c.d
  const dotted = lower.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted && /^(::ffff:|::|64:ff9b::)/.test(lower)) return isPrivateIPv4(dotted[1]);
  const hex = lower.match(/^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) {
    const hi = parseInt(hex[1], 16), lo = parseInt(hex[2], 16);
    return isPrivateIPv4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  if (lower === "::1" || lower === "::") return true;
  const first = parseInt(lower.split(":")[0] || "0", 16);
  return (
    (first & 0xfe00) === 0xfc00 || // fc00::/7 unique local
    (first & 0xffc0) === 0xfe80 || // fe80::/10 link-local
    (first & 0xffc0) === 0xfec0 || // fec0::/10 site-local
    (first & 0xff00) === 0xff00 || // multicast
    lower.startsWith("2001:db8") || lower.startsWith("2001:0db8")
  );
}
/**
 * Stops the server being used to probe internal services through a user-supplied SMTP host.
 * Returns the validated IP so the caller can connect to exactly that address (no second DNS lookup = no rebinding).
 */
async function resolvePublicHost(host: string) {
  const deny = () => new AppError("INVALID_HOST", "Use your email provider's public SMTP host.", 422);
  const name = host.trim().toLowerCase();
  if (name === "localhost" || name.endsWith(".localhost") || name.endsWith(".local") || name.endsWith(".internal")) throw deny();
  const addresses = net.isIP(name) ? [{ address: name }] : await lookup(name, { all: true }).catch(() => { throw new AppError("INVALID_HOST", "SMTP host could not be found.", 422); });
  if (!addresses.length || addresses.some(entry => isPrivateAddress(entry.address))) throw deny();
  return addresses[0].address;
}

const settingKey = (userId: string) => ({ group_key: { group: GROUP, key: userId } });

export async function getEmailAccount(userId: string): Promise<Stored | null> {
  const row = await prisma.systemSetting.findUnique({ where: settingKey(userId) });
  if (!row) return null;
  const defaults: Partial<Stored> = { status: "ACTIVE", replyTo: "" };
  return { ...defaults, ...(row.value as unknown as Stored) };
}
export async function getPublicEmailAccount(userId: string) {
  const stored = await getEmailAccount(userId);
  if (!stored) return null;
  const { passwordEnc, ...rest } = stored;
  return { ...rest, hasPassword: Boolean(passwordEnc) };
}
export async function saveEmailAccount(userId: string, input: EmailAccountInput) {
  const existing = await getEmailAccount(userId);
  if (!input.password && !existing?.passwordEnc) throw new AppError("PASSWORD_REQUIRED", "Enter the SMTP / app password.", 422);
  await resolvePublicHost(input.host);
  const { password, ...rest } = input;
  const value: Stored = { ...rest, passwordEnc: password ? encrypt(password) : existing!.passwordEnc };
  await prisma.systemSetting.upsert({
    where: settingKey(userId),
    create: { group: GROUP, key: userId, value, sensitive: true, updatedBy: userId },
    update: { value, updatedBy: userId },
  });
}
export async function deleteEmailAccount(userId: string) {
  await prisma.systemSetting.deleteMany({ where: { group: GROUP, key: userId } });
}

export type OutgoingMail = { to: string[]; subject: string; text: string; attachments?: { filename: string; content: Buffer; contentType: string }[] };
/** Sends through the SMTP account that belongs to `userId` — callers must pass the session user's id. */
export async function sendMailAsUser(userId: string, mail: OutgoingMail) {
  const account = await getEmailAccount(userId);
  if (!account) throw new AppError("EMAIL_NOT_SET_UP", "Set up your own email account first (Email Setup).", 409);
  if (account.status !== "ACTIVE") throw new AppError("EMAIL_INACTIVE", "Your email account is set to Inactive in Email Setup.", 409);
  // Connect to the validated IP and keep the real hostname for TLS SNI/certificate verification.
  const pinnedIp = await resolvePublicHost(account.host);
  const transport = nodemailer.createTransport({
    host: pinnedIp, name: account.host, tls: { servername: account.host }, port: account.port, secure: account.secure,
    auth: { user: account.username, pass: decrypt(account.passwordEnc) },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
  try {
    await transport.sendMail({ from: { name: account.fromName, address: account.fromEmail }, to: mail.to, subject: mail.subject, text: mail.text, attachments: mail.attachments, ...(account.replyTo ? { replyTo: account.replyTo } : {}) });
  } catch (error) {
    console.error("SMTP send failed", error instanceof Error ? error.message.slice(0, 300) : "unknown");
    throw new AppError("SMTP_FAILED", "The mail server rejected the message. Check your email account settings and try again.", 502);
  } finally { transport.close(); }
}
