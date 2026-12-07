/**
 * Wraps a scanned image in a one-page PDF so every scan opens in the browser's own PDF viewer
 * (page / zoom / rotate / download / print), exactly like an uploaded PDF. Returns a blob: URL.
 */
export async function imageToPdfUrl(url: string, title = "Scanned document"): Promise<string> {
  const { PDFDocument } = await import("pdf-lib");
  const blob = await (await fetch(url)).blob();
  const bitmap = await createImageBitmap(blob);
  // Re-encode as JPEG on white so any format (PNG, WebP, transparent scans) embeds the same way.
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0);
  const jpeg = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), "image/jpeg", 0.92));
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  const image = await pdf.embedJpg(await jpeg.arrayBuffer());
  const width = 595; // A4 width in points; height follows the scan's own proportions.
  const height = Math.max(200, Math.round((bitmap.height / bitmap.width) * width));
  const page = pdf.addPage([width, height]);
  page.drawImage(image, { x: 0, y: 0, width, height });
  const bytes = await pdf.save();
  return URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
}
