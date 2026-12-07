/**
 * Client IP is only taken from proxy headers when TRUST_PROXY=true (deployment sits behind exactly one
 * trusted reverse proxy that sets x-real-ip / appends to x-forwarded-for). Otherwise those headers are
 * client-spoofable and ignored, so rate limits cannot be evaded by rotating header values.
 */
export function requestContext(request: Request) {
  let ip: string | undefined;
  if (process.env.TRUST_PROXY === "true") {
    const forwarded = request.headers.get("x-forwarded-for");
    // Right-most x-forwarded-for entry is the one appended by our trusted proxy; left entries are client-controlled.
    ip =
      request.headers.get("x-real-ip")?.trim() ||
      forwarded?.split(",").map((x) => x.trim()).filter(Boolean).pop() ||
      undefined;
  }

  return {
    ip: ip && ip.length <= 45 ? ip : undefined,
    userAgent: request.headers.get("user-agent")?.slice(0, 500) || undefined,
    device: request.headers.get("sec-ch-ua-platform")?.replace(/"/g, "")?.slice(0, 100) || undefined,
  };
}
