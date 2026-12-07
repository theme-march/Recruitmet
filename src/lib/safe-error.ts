import { AppError } from "@/lib/errors";

/**
 * Message that is safe to return to a client. Only deliberate, user-facing errors (AppError or the plain
 * `Error`s that service code throws for validation) keep their text; database/driver errors and anything
 * else collapse to `fallback`. Always log the original error server-side before calling this.
 */
export function clientSafeMessage(error: unknown, fallback: string): string {
  if (error instanceof AppError) return error.message;
  const status = (error as { status?: unknown } | null)?.status;
  if (error instanceof Error && typeof status === "number" && status >= 400 && status < 500) return error.message;
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    const internal =
      /^Prisma/.test(error.name) ||
      (typeof code === "string" && /^(P\d{4}|E[A-Z]+)$/.test(code)) ||
      /prisma|\bat\s+\S+:\d+|ECONN|ETIMEDOUT|SELECT |INSERT |UPDATE /i.test(error.message) ||
      error.message.length > 300;
    if (!internal && error.constructor === Error) return error.message;
  }
  return fallback;
}

/** Status for an error: honour AppError statuses, otherwise `fallback`. */
export function clientSafeStatus(error: unknown, fallback = 500): number {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" && status >= 400 && status < 600 ? status : fallback;
}
