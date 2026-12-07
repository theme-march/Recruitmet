/** Returns the URL only when it is http(s) or a same-origin relative path; otherwise undefined. */
export function safeUrl(value?: string | null, options: { allowData?: boolean } = {}): string | undefined {
  const url = (value ?? "").trim();
  if (!url) return undefined;
  if (url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\")) return url;
  if (options.allowData && /^data:(image\/(png|jpe?g|webp|gif)|application\/pdf)[;,]/i.test(url)) return url;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? url : undefined;
  } catch {
    return undefined;
  }
}
