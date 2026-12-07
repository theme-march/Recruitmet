import { AppError } from "@/lib/errors";

/** Returns the message only for deliberate AppErrors; hides raw Prisma/runtime errors. */
export function safeActionError(err: unknown, fallback: string): string {
  if (err instanceof AppError) return err.message;
  console.error(`[server-action] ${fallback}`, err);
  return fallback;
}
