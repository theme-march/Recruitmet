import test from "node:test";
import assert from "node:assert/strict";
import { replacePhotoBackground } from "../src/lib/photo-background.ts";

function image(width: number, height: number, rgb: number[]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([...rgb, 255], i);
  return data;
}
function pixel(data: Uint8ClampedArray, width: number, x: number, y: number) { return [...data.slice((y * width + x) * 4, (y * width + x) * 4 + 4)]; }

test("recolors the connected backdrop while preserving the subject and original pixels", () => {
  const data = image(7, 7, [210, 220, 240]);
  for (let y = 1; y <= 5; y++) for (let x = 2; x <= 4; x++) data.set([60, 35, 20, 255], (y * 7 + x) * 4);
  // An isolated patch of the same colour within the subject must not be replaced.
  data.set([210, 220, 240, 255], (3 * 7 + 3) * 4);
  const output = replacePhotoBackground(data, 7, 7, { color: "#ffffff", strength: 40 });
  assert.deepEqual(pixel(output, 7, 0, 0), [255, 255, 255, 255]);
  assert.deepEqual(pixel(output, 7, 2, 3), [60, 35, 20, 255]);
  assert.deepEqual(pixel(output, 7, 3, 3), [210, 220, 240, 255]);
  assert.deepEqual(pixel(data, 7, 0, 0), [210, 220, 240, 255]);
});

test("supports custom colour, a picked background sample and strength adjustment", () => {
  const data = image(3, 3, [20, 30, 40]);
  data.set([120, 130, 140, 255], (1 * 3 + 1) * 4);
  const output = replacePhotoBackground(data, 3, 3, { color: "#4389d9", strength: 10, sample: { x: 0.5, y: 0.5 } });
  assert.deepEqual(pixel(output, 3, 1, 1), [67, 137, 217, 255]);
  assert.deepEqual(pixel(output, 3, 0, 0), [20, 30, 40, 255]);
  const gradient = image(3, 1, [100, 100, 100]);
  gradient.set([120, 120, 120, 255], 4);
  assert.deepEqual(pixel(replacePhotoBackground(gradient, 3, 1, { color: "#ffffff", strength: 10 }), 3, 1, 0), [120, 120, 120, 255]);
  assert.deepEqual(pixel(replacePhotoBackground(gradient, 3, 1, { color: "#ffffff", strength: 100 }), 3, 1, 0), [255, 255, 255, 255]);
});

test("fills transparent edges and rejects invalid colors", () => {
  const data = image(3, 3, [10, 20, 30]);
  data[3] = 0;
  assert.deepEqual(pixel(replacePhotoBackground(data, 3, 3, { color: "#eeeeee", strength: 5 }), 3, 0, 0), [238, 238, 238, 255]);
  assert.throws(() => replacePhotoBackground(data, 3, 3, { color: "red", strength: 5 }));
});

test("does not recolor a pale shirt touching the bottom edge of a portrait", () => {
  const width = 11, height = 11;
  const data = image(width, height, [210, 220, 240]);
  // Dark jacket encloses the collar, but the white shirt reaches the photo's bottom edge.
  for (let y = 3; y < height; y++) for (let x = 2; x <= 8; x++) data.set([25, 35, 50, 255], (y * width + x) * 4);
  for (let y = 6; y < height; y++) for (let x = 4; x <= 6; x++) data.set([235, 235, 245, 255], (y * width + x) * 4);
  for (const strength of [45, 90, 150]) {
    const output = replacePhotoBackground(data, width, height, { color: "#3048bb", strength });
    assert.deepEqual(pixel(output, width, 0, 0), [48, 72, 187, 255]);
    assert.deepEqual(pixel(output, width, 0, 10), [48, 72, 187, 255], "background remains recolored down both sides");
    for (let y = 6; y < height; y++) for (let x = 4; x <= 6; x++) {
      assert.deepEqual(pixel(output, width, x, y), pixel(data, width, x, y), "every shirt pixel must retain its original color");
    }
  }
});

test("does not seed an isolated pale sleeve on a side edge below the jacket", () => {
  const width = 9, height = 9;
  const data = image(width, height, [210, 220, 240]);
  for (let y = 4; y < height; y++) for (let x = 0; x < width; x++) data.set([20, 30, 40, 255], (y * width + x) * 4);
  for (let y = 6; y < height; y++) data.set([210, 220, 240, 255], (y * width) * 4);
  const output = replacePhotoBackground(data, width, height, { color: "#4389d9", strength: 45 });
  assert.deepEqual(pixel(output, width, 0, 0), [67, 137, 217, 255]);
  assert.deepEqual(pixel(output, width, 0, 7), [210, 220, 240, 255]);
});

test("removes old white from anti-aliased hair edges without recoloring solid hair", () => {
  const width = 21, height = 21;
  const data = image(width, height, [255, 255, 255]);
  for (let y = 5; y < height; y++) for (let x = 5; x <= 15; x++) data.set([180, 180, 180, 255], (y * width + x) * 4);
  for (let y = 6; y < height; y++) for (let x = 6; x <= 14; x++) data.set([30, 30, 30, 255], (y * width + x) * 4);
  const output = replacePhotoBackground(data, width, height, { color: "#4389d9", strength: 45, edgeCleanup: 2 });
  const edge = pixel(output, width, 5, 10);
  assert.ok(edge[0] < 75 && edge[1] < 120 && edge[2] < 175, "white fringe should be recomposited as dark hair over blue");
  assert.deepEqual(pixel(output, width, 10, 10), [30, 30, 30, 255]);
  assert.deepEqual(pixel(data, width, 5, 10), [180, 180, 180, 255]);
  const disabled = replacePhotoBackground(data, width, height, { color: "#4389d9", strength: 45, edgeCleanup: 0 });
  assert.deepEqual(pixel(disabled, width, 5, 10), [180, 180, 180, 255]);
});
