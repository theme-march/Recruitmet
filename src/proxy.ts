import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { authSecret } from "@/lib/auth-policy";

const publicPaths = [
  "/login",
  "/forgot-password",
  "/reset-password",
  "/api/auth/login",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/health",
  "/logo.png",
  "/brand-icon",
  "/icon.png",
  "/icon.svg",
  "/favicon.png",
  "/favicon.svg",
  "/apple-touch-icon.png",
];

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function allowedOrigins(request: NextRequest) {
  const list = new Set<string>([request.nextUrl.origin]);
  if (process.env.TRUST_PROXY === "true") {
    const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    if (host) list.add(`${proto}://${host}`);
  }
  for (const o of (process.env.ALLOWED_ORIGINS || "").split(",")) {
    const v = o.trim().replace(/\/$/, "");
    if (v) list.add(v);
  }
  return list;
}

/** CSRF defence: mutating, cookie-authenticated requests must come from a same-origin (or allow-listed) page. */
function crossSiteBlocked(request: NextRequest, requireHeader: boolean) {
  if (!MUTATING.has(request.method)) return false;
  const origin = request.headers.get("origin");
  let source = origin;
  if (!source || source === "null") {
    const referer = request.headers.get("referer");
    try {
      source = referer ? new URL(referer).origin : origin;
    } catch {
      source = null;
    }
  }
  if (!source) return requireHeader;
  return !allowedOrigins(request).has(source);
}

const csrfDenied = () =>
  NextResponse.json({ error: { code: "CSRF_BLOCKED", message: "Cross-origin request blocked." } }, { status: 403 });

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasBearer = request.headers.get("authorization")?.toLowerCase().startsWith("bearer ");
  if (pathname.startsWith("/api/") && !hasBearer) {
    // Public auth endpoints: reject a present-but-foreign Origin (login CSRF); authenticated endpoints also require one.
    const isPublic = publicPaths.includes(pathname);
    if (crossSiteBlocked(request, !isPublic && request.cookies.has("orbit_session"))) return csrfDenied();
  }
  if (publicPaths.some((path) => pathname === path) || pathname.startsWith("/_next")) {
    return NextResponse.next();
  }

  let token = request.cookies.get("orbit_session")?.value;
  if (!token) {
    const auth = request.headers.get("authorization");
    if (auth?.toLowerCase().startsWith("bearer ")) {
      token = auth.slice(7).trim();
    }
  }
  try {
    if (!token) throw new Error("No session");
    const { payload } = await jwtVerify(
      token,
      authSecret(),
      { algorithms: ["HS256"] }
    );
    if (!payload.userId || !payload.exp || Date.now() >= payload.exp * 1000) {
      throw new Error("Expired or invalid session payload");
    }
    const requestHeaders = new Headers(request.headers);
    if (token && !request.cookies.has("orbit_session")) {
      const existingCookie = request.headers.get("cookie") || "";
      const cookieAddition = `orbit_session=${token}`;
      requestHeaders.set("cookie", existingCookie ? `${existingCookie}; ${cookieAddition}` : cookieAddition);
      return NextResponse.next({
        request: {
          headers: requestHeaders,
        },
      });
    }
    return NextResponse.next();
  } catch {
    if (pathname.startsWith("/api/")) {
      const response = NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Authentication required" } },
        { status: 401 }
      );
      if (token) response.cookies.delete("orbit_session");
      return response;
    }
    const response = NextResponse.redirect(new URL("/login", request.url));
    if (token) response.cookies.delete("orbit_session");
    return response;
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
