import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, rgb } from "pdf-lib";
import sharp from "sharp";
import { passportOcrImages, PassportInputError } from "../src/lib/ocr/passport-input.ts";

async function pdfBytes(pages: number) {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < pages; i++) {
    const page = pdf.addPage([300, 200]);
    page.drawRectangle({ x: 0, y: 0, width: 300, height: 200, color: i ? rgb(0, 0, 1) : rgb(1, 0, 0) });
  }
  return Buffer.from(await pdf.save());
}

test("renders both passport PDF pages as separate OCR images in order", async () => {
  const images = await passportOcrImages(await pdfBytes(2), "application/pdf");
  assert.equal(images.length, 2);
  for (const [i, image] of images.entries()) {
    const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(info.width, 900);
    assert.equal(info.height, 600);
    assert.equal(data[i ? 2 : 0], 255);
    assert.equal(data[i ? 0 : 2], 0);
  }
});

test("accepts a single-page PDF and keeps valid images unchanged", async () => {
  assert.equal((await passportOcrImages(await pdfBytes(1), "application/pdf")).length, 1);
  const image = await sharp({ create: { width: 10, height: 10, channels: 3, background: "white" } }).png().toBuffer();
  assert.equal((await passportOcrImages(image, "image/png"))[0], image);
});

test("rejects invalid, mislabeled, oversized and overly long passport inputs", async () => {
  await assert.rejects(passportOcrImages(Buffer.from("fake PDF"), "application/pdf"), PassportInputError);
  await assert.rejects(passportOcrImages(Buffer.from("%PDF-invalid"), "application/pdf"), /valid, unlocked/);
  await assert.rejects(passportOcrImages(await pdfBytes(3), "application/pdf"), /at most 2 pages/);
  await assert.rejects(passportOcrImages(Buffer.alloc(10 * 1024 * 1024 + 1), "application/pdf"), /10 MB/);
  await assert.rejects(passportOcrImages(await pdfBytes(1), "image/jpeg"), /valid PDF/);
});
