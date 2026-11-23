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

/** Whole-document OCR; unlike passport OCR this never crops to the MRZ. */
export async function readWorkflowDocument(buffer: Buffer, mime: string): Promise<{ text: string; pages: number }> {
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
      if (pdf.numPages > 5) throw new Error("Please upload a PDF with at most 5 pages for OCR.");
      const texts: string[] = [];
      for (let number = 1; number <= pdf.numPages; number++) {
        const page = await pdf.getPage(number);
        // Render both scanned and digital PDFs to preserve the positions of labels and values.
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(2, 2400 / base.width, 3200 / base.height);
        const viewport = page.getViewport({ scale });
        const { createCanvas } = await import("@napi-rs/canvas");
        const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        await timed(page.render({ canvas: canvas as never, canvasContext: canvas.getContext("2d") as never, viewport }).promise);
        texts.push(await recognize(canvas.toBuffer("image/png")));
        page.cleanup();
      }
      return { text: texts.join("\n"), pages: pdf.numPages };
    } finally { await loading.destroy(); }
  } finally { await worker?.terminate(); }
}
