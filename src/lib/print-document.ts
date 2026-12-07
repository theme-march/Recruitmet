/**
 * Prints one scanned document (image or PDF) on its own. The app's global print styles hide everything but
 * receipts and slips, so calling window.print() on a viewer dialog produces a blank page; this renders just the
 * document inside a hidden frame instead.
 */
export function printDocument(url: string, options: { title?: string; rotation?: number; pdf?: boolean } = {}) {
  if (typeof document === "undefined" || !url) return;
  const { title = "Document", rotation = 0, pdf = false } = options;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  const cleanup = () => window.setTimeout(() => frame.remove(), 1500);

  if (pdf) {
    frame.src = url;
    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        window.open(url, "_blank", "noopener");
      }
      cleanup();
    };
    document.body.appendChild(frame);
    return;
  }

  const sideways = rotation % 180 !== 0;
  const safeTitle = title.replace(/[<>&"]/g, "");
  frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><title>${safeTitle}</title>
<style>
  @page { margin: 10mm; }
  html, body { margin: 0; height: 100%; background: #fff; }
  body { display: flex; align-items: center; justify-content: center; }
  img { max-width: 100%; max-height: ${sideways ? "100vw" : "100vh"}; object-fit: contain; transform: rotate(${rotation}deg); ${sideways ? "max-width: 100vh;" : ""} -webkit-print-color-adjust: exact; print-color-adjust: exact; }
</style></head><body><img id="doc" alt="${safeTitle}" src="${url.replace(/"/g, "&quot;")}"></body></html>`;
  frame.onload = () => {
    const img = frame.contentDocument?.getElementById("doc") as HTMLImageElement | null;
    const go = () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      cleanup();
    };
    if (!img || img.complete) go();
    else { img.onload = go; img.onerror = cleanup; }
  };
  document.body.appendChild(frame);
}
