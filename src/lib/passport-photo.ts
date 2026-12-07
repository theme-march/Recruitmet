export const PASSPORT_PHOTO_WIDTH = 413;
export const PASSPORT_PHOTO_HEIGHT = 531;

export function isPassportPhotoStage(stage: { label?: string; code?: string; subtitle?: string | null }) {
  // Matches "Passport (Size) Photo" in the name, code or subtitle, and the standard stage named just "Photo".
  return /passport[\s_-]*(?:size[\s_-]*)?photo/i.test(`${stage.label || ""} ${stage.code || ""} ${stage.subtitle || ""}`)
    || /^\s*photo\s*$/i.test(stage.label || "");
}

export type PassportPhotoPosition = { x: number; y: number; zoom: number };
export const DEFAULT_PHOTO_POSITION: PassportPhotoPosition = { x: 0.5, y: 0.5, zoom: 1 };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

/** Crop to 35:45 without stretching, using the same position and zoom as the preview. */
export function passportPhotoCrop(width: number, height: number, position: PassportPhotoPosition = DEFAULT_PHOTO_POSITION) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) throw new Error("Invalid photo dimensions.");
  const ratio = PASSPORT_PHOTO_WIDTH / PASSPORT_PHOTO_HEIGHT;
  const cropWidth = Math.min(width, height * ratio) / clamp(position.zoom, 1, 3);
  const cropHeight = cropWidth / ratio;
  return {
    x: (width - cropWidth) / 2 + (clamp(position.x, 0, 1) - 0.5) * width,
    y: (height - cropHeight) / 2 + (clamp(position.y, 0, 1) - 0.5) * height,
    width: cropWidth, height: cropHeight,
  };
}

/** Move freely, including at 100% zoom; uncovered output is filled white. */
export function movePassportPhoto(width: number, height: number, position: PassportPhotoPosition, dx: number, dy: number, previewWidth: number, previewHeight: number): PassportPhotoPosition {
  if (previewWidth <= 0 || previewHeight <= 0) return position;
  const crop = passportPhotoCrop(width, height, position);
  return { ...position,
    x: clamp(position.x - dx * crop.width / previewWidth / width, 0, 1),
    y: clamp(position.y - dy * crop.height / previewHeight / height, 0, 1),
  };
}

/** Attach 300 DPI density to the browser's JPEG, when it carries a JFIF header. */
export function passportPhotoJpegDensity(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const output = Uint8Array.from(bytes);
  if (output.length >= 18 && output[0] === 255 && output[1] === 216 && output[2] === 255 && output[3] === 224 && String.fromCharCode(...output.subarray(6, 11)) === "JFIF\0") {
    output[13] = 1;
    output[14] = output[16] = 1;
    output[15] = output[17] = 44; // 0x012c = 300 dots per inch
  }
  return output;
}

export async function resizePassportPhoto(file: File, position: PassportPhotoPosition = DEFAULT_PHOTO_POSITION, backgroundColor = "#ffffff"): Promise<File> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const crop = passportPhotoCrop(bitmap.width, bitmap.height, position);
    const canvas = document.createElement("canvas");
    canvas.width = PASSPORT_PHOTO_WIDTH;
    canvas.height = PASSPORT_PHOTO_HEIGHT;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Photo resizing is unavailable in this browser.");
    context.fillStyle = /^#[0-9a-f]{6}$/i.test(backgroundColor) ? backgroundColor : "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    // Draw with the same transform as the preview; canvas clips the edges.
    const scale = canvas.width / crop.width;
    context.drawImage(bitmap, -crop.x * scale, -crop.y * scale, bitmap.width * scale, bitmap.height * scale);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error("Could not resize photo. Try another image.")), "image/jpeg", 0.95));
    const bytes = passportPhotoJpegDensity(new Uint8Array(await blob.arrayBuffer()));
    return new File([bytes], `${file.name.replace(/\.[^.]+$/, "")}-passport-35x45mm.jpg`, { type: "image/jpeg" });
  } finally { bitmap.close(); }
}
