import { createWorker } from "tesseract.js";
import sharp from "sharp";

async function timed<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Document OCR timed out.")), 20_000);
    })]);
  } finally { clearTimeout(timer); }
}


type TextItem = { str: string; transform: number[]; width: number; height: number };

/** Rebuilds readable lines from a digital PDF's own text layer (exact characters, with wide gaps kept between columns). */
function pageTextFromLayer(items: unknown[]): string {
  const words = (items as Partial<TextItem>[])
    .filter((item): item is TextItem => typeof item.str === "string" && item.str.trim().length > 0 && Array.isArray(item.transform))
    .map((item) => ({ str: item.str, x: item.transform[4], y: item.transform[5], w: item.width || 0, h: Math.abs(item.height || item.transform[3] || 10) }));
  if (!words.length) return "";
  words.sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: (typeof words)[] = [];
  for (const word of words) {
    const row = rows.find((r) => Math.abs(r[0].y - word.y) <= Math.max(2, word.h * 0.4));
    if (row) row.push(word); else rows.push([word]);
  }
  return rows
    .sort((a, b) => b[0].y - a[0].y)
    .map((row) => {
      row.sort((a, b) => a.x - b.x);
      let line = "";
      let end = 0;
      row.forEach((word, index) => {
        const gap = word.x - end;
        const unit = word.h * 0.5;
        line += index === 0 ? word.str : (gap > unit * 2.5 ? "   " : gap > unit * 0.15 || /\s$/.test(line) ? " " : "") + word.str;
        end = word.x + word.w;
      });
      return line.trim();
    })
    .filter(Boolean)
    .join("\n");
}

/** Whole-document OCR; unlike passport OCR this never crops to the MRZ. */
export async function readWorkflowDocument(buffer: Buffer, mime: string, options: { supplementTextLayer?: boolean } = {}): Promise<{ text: string; pages: number }> {
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  const recognize = async (image: Buffer) => {
    if (!worker) {
      const initializing = createWorker("eng");
      try { worker = await timed(initializing); }
      catch (error) { void initializing.then(lateWorker => lateWorker.terminate(), () => {}); throw error; }
    }
    const prepared = await sharp(image, { limitInputPixels: 40_000_000 })
      .rotate().resize(2400, 3200, { fit: "inside", withoutEnlargement: true })
      .grayscale().normalize().png().toBuffer();
    return (await timed(worker.recognize(prepared))).data.text;
  };
  try {
    if (mime !== "application/pdf") return { text: await recognize(buffer), pages: 1 };
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const loading = getDocument({ data: new Uint8Array(buffer), useSystemFonts: true });
    try {
      const pdf = await timed(loading.promise);
      // Long documents (e.g. an invitation with attachments) are read from their first 5 pages only.
      const texts: string[] = [];
      for (let number = 1; number <= Math.min(pdf.numPages, 5); number++) {
        const page = await pdf.getPage(number);
        // Digital PDFs (saved from a browser or portal) carry exact text: use it, and only OCR pages that have none.
        const layerText = pageTextFromLayer((await page.getTextContent()).items);
        const hasTextLayer = layerText.replace(/\s/g, "").length >= 80;
        if (hasTextLayer) {
          texts.push(layerText);
          if (!options.supplementTextLayer) { page.cleanup(); continue; }
        }
        // Render both scanned and digital PDFs to preserve the positions of labels and values.
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(3, 2400 / base.width, 3200 / base.height);
        const viewport = page.getViewport({ scale });
        const { createCanvas } = await import("@napi-rs/canvas");
        const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        await timed(page.render({ canvas: canvas as never, canvasContext: canvas.getContext("2d") as never, viewport }).promise);
        try { texts.push(await recognize(canvas.toBuffer("image/png"))); }
        catch (error) { if (!hasTextLayer) throw error; } // Keep exact digital fields if supplemental logo OCR fails.
        page.cleanup();
      }
      return { text: texts.join("\n"), pages: pdf.numPages };
    } finally { await loading.destroy(); }
  } finally { await worker?.terminate(); }
}
