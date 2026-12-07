/**
 * Renders a DOM element into an A4 PDF (one or more pages) and returns it as a Blob.
 * The element should be laid out at A4 width (about 794px) so the page looks right on paper.
 * Browser only: html2canvas and pdf-lib are loaded on demand.
 */
export async function htmlElementToPdfBlob(node: HTMLElement, title: string): Promise<Blob> {
  const [{ default: html2canvas }, { PDFDocument }] = await Promise.all([import("html2canvas"), import("pdf-lib")]);
  // Lay the clone out as wide as the A4 page even on a phone, otherwise html2canvas clips at the screen width.
  const windowWidth = Math.max(window.innerWidth, Math.ceil(node.getBoundingClientRect().width) + 64);
  const canvas = await html2canvas(node, { scale: 2.5, backgroundColor: "#ffffff", useCORS: true, logging: false, windowWidth });
  const pdf = await PDFDocument.create();
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const slicePx = Math.floor((canvas.width * pageHeight) / pageWidth);
  const pages = Math.max(1, Math.ceil(canvas.height / slicePx));

  for (let index = 0; index < pages; index++) {
    const sliceHeight = Math.min(slicePx, canvas.height - index * slicePx);
    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = sliceHeight;
    const context = slice.getContext("2d");
    if (!context) throw new Error("Canvas is not available");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, slice.width, slice.height);
    context.drawImage(canvas, 0, index * slicePx, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
    const image = await pdf.embedJpg(slice.toDataURL("image/jpeg", 0.92));
    const page = pdf.addPage([pageWidth, pageHeight]);
    const drawHeight = (sliceHeight * pageWidth) / canvas.width;
    page.drawImage(image, { x: 0, y: pageHeight - drawHeight, width: pageWidth, height: drawHeight });
  }

  pdf.setTitle(title);
  const bytes = await pdf.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}
