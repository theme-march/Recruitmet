export class PassportInputError extends Error {}

/** Render passport PDF pages before passing them to the image-only OCR engine. */
export async function passportOcrImages(buffer: Buffer, mime: string): Promise<Buffer[]> {
  if (buffer.length === 0 || buffer.length > 10 * 1024 * 1024) {
    throw new PassportInputError("Passport file must be between 1 byte and 10 MB.");
  }
  if (mime !== "application/pdf") {
    const png = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const jpeg = buffer.length > 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
    const webp = buffer.length > 12 && buffer.subarray(0, 4).toString() === "RIFF" && buffer.subarray(8, 12).toString() === "WEBP";
    if (!({ "image/png": png, "image/jpeg": jpeg, "image/webp": webp }[mime])) {
      throw new PassportInputError("Please upload a valid PDF, JPEG, PNG or WebP passport file.");
    }
    return [buffer];
  }
  if (buffer.subarray(0, 5).toString() !== "%PDF-") throw new PassportInputError("Invalid PDF file content.");
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loading = getDocument({ data: new Uint8Array(buffer), useSystemFonts: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        const pdf = await loading.promise;
        if (pdf.numPages > 2) throw new PassportInputError("Use a passport PDF with at most 2 pages (photo and address pages) for OCR.");
        const images: Buffer[] = [];
        const { createCanvas } = await import("@napi-rs/canvas");
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          try {
            const base = page.getViewport({ scale: 1 });
            const scale = Math.min(3, 2400 / base.width, 3200 / base.height);
            const viewport = page.getViewport({ scale });
            const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
            await page.render({ canvas: canvas as never, canvasContext: canvas.getContext("2d") as never, viewport, background: "white" }).promise;
            images.push(canvas.toBuffer("image/png"));
          } finally { page.cleanup(); }
        }
        return images;
      })(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new PassportInputError("PDF processing timed out. Please try a smaller passport PDF.")), 20_000); }),
    ]);
  } catch (error) {
    if (error instanceof PassportInputError) throw error;
    throw new PassportInputError("Could not read this PDF. Upload a valid, unlocked passport PDF.");
  } finally {
    clearTimeout(timer);
    await loading.destroy();
  }
}
