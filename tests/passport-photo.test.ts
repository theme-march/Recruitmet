import test from "node:test";
import assert from "node:assert/strict";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { passportPhotoCrop, movePassportPhoto, passportPhotoJpegDensity, isPassportPhotoStage, resizePassportPhoto } from "../src/lib/passport-photo.ts";

test("centre crop preserves proportions for landscape, portrait and already-sized photos", () => {
  for (const [width, height] of [[1600, 900], [600, 1400], [413, 531]]) {
    const crop = passportPhotoCrop(width, height);
    assert.ok(Math.abs(crop.width / crop.height - 7 / 9) < 0.00001);
    assert.ok(crop.x >= 0 && crop.y >= 0);
    assert.ok(crop.width <= width && crop.height <= height);
    assert.ok(Math.abs(crop.x * 2 + crop.width - width) < 0.00001);
  }
  assert.throws(() => passportPhotoCrop(0, 100));
});

test("only passport photo stages use the sizing prompt", () => {
  assert.equal(isPassportPhotoStage({ label: "Passport Size Photo" }), true);
  assert.equal(isPassportPhotoStage({ code: "PASSPORT_PHOTO" }), true);
  assert.equal(isPassportPhotoStage({ label: "Passport Entry" }), false);
  assert.equal(isPassportPhotoStage({ label: "Photo", subtitle: "Passport Photo" }), true);
  assert.equal(isPassportPhotoStage({ label: "Photo" }), true);
  assert.equal(isPassportPhotoStage({ label: "Medical" }), false);
});

test("resizing produces a 413 × 531 JPEG without modifying the original file", async () => {
  const originalDocument = globalThis.document;
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  let closed = false;
  try {
    Object.assign(globalThis, {
      createImageBitmap: async (file: File) => {
        const image = await loadImage(Buffer.from(await file.arrayBuffer()));
        Object.assign(image, { close: () => { closed = true; } });
        return image;
      },
      document: { createElement: () => {
        const canvas = createCanvas(1, 1);
        Object.assign(canvas, { toBlob: (callback: (blob: Blob) => void) => callback(new Blob([Uint8Array.from(canvas.toBuffer("image/jpeg"))], { type: "image/jpeg" })) });
        return canvas;
      } },
    });
    const source = createCanvas(1000, 600);
    const ctx = source.getContext("2d");
    ctx.fillStyle = "red"; ctx.fillRect(0, 0, 1000, 600);
    ctx.fillStyle = "blue"; ctx.fillRect(300, 0, 400, 600);
    const bytes = source.toBuffer("image/png");
    const original = new File([Uint8Array.from(bytes)], "portrait.png", { type: "image/png" });
    const result = await resizePassportPhoto(original);
    const image = await loadImage(Buffer.from(await result.arrayBuffer()));
    assert.equal(image.width, 413);
    assert.equal(image.height, 531);
    assert.equal(result.type, "image/jpeg");
    assert.equal(result.name, "portrait-passport-35x45mm.jpg");
    assert.deepEqual(Buffer.from(await original.arrayBuffer()), bytes);
    assert.equal(closed, true);
    const moved = await resizePassportPhoto(original, { x: 0.2, y: 0.5, zoom: 2 });
    const movedImage = await loadImage(Buffer.from(await moved.arrayBuffer()));
    const sample = createCanvas(413, 531);
    const sampleContext = sample.getContext("2d");
    sampleContext.drawImage(movedImage, 0, 0);
    const pixel = sampleContext.getImageData(206, 265, 1, 1).data;
    assert.ok(pixel[0] > 230 && pixel[2] < 25, "saved crop must use the chosen left red region rather than the centre blue region");
    const shifted = await resizePassportPhoto(original, { x: 0.5, y: 0.25, zoom: 1 });
    sampleContext.drawImage(await loadImage(Buffer.from(await shifted.arrayBuffer())), 0, 0);
    const top = sampleContext.getImageData(206, 20, 1, 1).data;
    assert.ok(top[0] > 245 && top[1] > 245 && top[2] > 245, "moving the image down at 100% leaves white padding at the top");
    const subject = sampleContext.getImageData(206, 300, 1, 1).data;
    assert.ok(subject[2] > 230 && subject[0] < 25, "the source photo remains visible below the padding");
    const colored = await resizePassportPhoto(original, { x: 0.5, y: 0.25, zoom: 1 }, "#4389d9");
    sampleContext.drawImage(await loadImage(Buffer.from(await colored.arrayBuffer())), 0, 0);
    const border = sampleContext.getImageData(206, 20, 1, 1).data;
    assert.ok(Math.abs(border[0] - 67) < 4 && Math.abs(border[1] - 137) < 4 && Math.abs(border[2] - 217) < 4, "saved border uses the selected background color");
  } finally { Object.assign(globalThis, { document: originalDocument, createImageBitmap: originalCreateImageBitmap }); }
});

test("sets 300 DPI in JFIF metadata without altering the input", () => {
  const bytes = Uint8Array.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1]);
  const result = passportPhotoJpegDensity(bytes);
  assert.deepEqual([...result.slice(13, 18)], [1, 1, 44, 1, 44]);
  assert.equal(bytes[13], 0);
});


test("drag and trackpad movement update crop coordinates and clamp at every edge", () => {
  const initial = { x: 0.5, y: 0.5, zoom: 2 };
  const moved = movePassportPhoto(1000, 600, initial, 25, 30, 175, 225);
  assert.ok(moved.x < initial.x && moved.y < initial.y);
  const edge = movePassportPhoto(1000, 600, initial, -100000, -100000, 175, 225);
  assert.equal(edge.x, 1); assert.equal(edge.y, 1);
  const crop = passportPhotoCrop(1000, 600, edge);
  assert.ok(crop.x < 1000 && crop.y < 600, "movement limits keep part of the original photo visible");
});

test("moves vertically and horizontally at 100% zoom, including exact passport proportions", () => {
  const initial = { x: 0.5, y: 0.5, zoom: 1 };
  for (const [width, height] of [[413, 531], [1000, 600], [600, 1400]]) {
    const down = movePassportPhoto(width, height, initial, 0, 25, 175, 225);
    const up = movePassportPhoto(width, height, initial, 0, -25, 175, 225);
    assert.ok(down.y < 0.5 && up.y > 0.5);
    const shifted = movePassportPhoto(width, height, initial, 20, 25, 175, 225);
    assert.ok(shifted.x < 0.5 && shifted.y < 0.5);
    const before = passportPhotoCrop(width, height, initial);
    const after = passportPhotoCrop(width, height, shifted);
    assert.ok(Math.abs((before.y - after.y) / before.height * 225 - 25) < 0.00001, "saved crop and preview use the exact same vertical distance");
    assert.ok(Math.abs(after.width / after.height - 7 / 9) < 0.00001);
  }
});
