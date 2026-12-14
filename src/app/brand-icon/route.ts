import { connection } from "next/server";
import { loadBrandSettings } from "@/lib/settings-server";

// Browser-tab icon: the logo uploaded in General Settings, otherwise the bundled one.
export async function GET(request: Request) {
  await connection();
  const { logoUrl } = await loadBrandSettings();
  const data = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/.exec(logoUrl);
  if (data) return new Response(Buffer.from(data[2], "base64"), { headers: { "Content-Type": data[1], "Cache-Control": "public, max-age=300" } });
  return Response.redirect(/^https?:\/\//i.test(logoUrl) ? logoUrl : new URL("/favicon.png", request.url));
}
