export type PhotoBackgroundOptions = { color: string; strength: number; edgeCleanup?: number; sample?: { x: number; y: number } };

/** Replace backdrop connected to the portrait's top edge or an explicitly picked background sample. */
export function replacePhotoBackground(data: Uint8ClampedArray, width: number, height: number, options: PhotoBackgroundOptions) {
  if (data.length !== width * height * 4 || !/^#[0-9a-f]{6}$/i.test(options.color)) throw new Error("Invalid photo background settings.");
  const output = new Uint8ClampedArray(data);
  const sampleX = Math.min(width - 1, Math.max(0, Math.round((options.sample?.x ?? 0.01) * (width - 1))));
  const sampleY = Math.min(height - 1, Math.max(0, Math.round((options.sample?.y ?? 0.01) * (height - 1))));
  const sample = (sampleY * width + sampleX) * 4;
  const target = [1, 3, 5].map(start => parseInt(options.color.slice(start, start + 2), 16));
  const limit = Math.max(5, Math.min(150, options.strength));
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0, tail = 0;
  const add = (pixel: number) => {
    if (visited[pixel]) return;
    visited[pixel] = 1;
    const offset = pixel * 4;
    const distance = data[offset + 3] < 16 ? 0 : Math.hypot(data[offset] - data[sample], data[offset + 1] - data[sample + 1], data[offset + 2] - data[sample + 2]);
    if (distance > limit) return;
    visited[pixel] = 2;
    for (let channel = 0; channel < 3; channel++) output[offset + channel] = target[channel];
    output[offset + 3] = 255;
    queue[tail++] = pixel;
  };
  // Shirts and sleeves commonly touch the bottom/side edges. Seeding those
  // edges independently also recolors pale clothing inside a dark jacket.
  // Let the backdrop reach the sides through its connection to the top instead.
  for (let x = 0; x < width; x++) add(x);
  add(sampleY * width + sampleX);
  while (head < tail) {
    const pixel = queue[head++];
    if (pixel % width > 0) add(pixel - 1);
    if (pixel % width < width - 1) add(pixel + 1);
    if (pixel >= width) add(pixel - width);
    if (pixel < width * (height - 1)) add(pixel + width);
  }
  // Remove old bright-background colour from the thin anti-aliased hair outline.
  // Estimate edge coverage against nearby opaque dark hair, then composite onto
  // the new background. Work only beside the connected backdrop, never inside it.
  const cleanup = Math.max(0, Math.min(4, options.edgeCleanup ?? 2));
  if (cleanup > 0) {
    const radius = Math.max(1, Math.min(6, Math.round(cleanup * Math.max(1, Math.min(width, height) / 600))));
    const edges: { pixel: number; bgX: number; bgY: number; depth: number }[] = [];
    const enqueue = (pixel: number, bgX: number, bgY: number, depth: number) => {
      if (visited[pixel] >= 2) return;
      visited[pixel] = 3;
      edges.push({ pixel, bgX, bgY, depth });
    };
    for (let i = 0; i < tail; i++) {
      const pixel = queue[i], x = pixel % width, y = Math.floor(pixel / width);
      if (x > 0) enqueue(pixel - 1, x, y, 1);
      if (x < width - 1) enqueue(pixel + 1, x, y, 1);
      if (y > 0) enqueue(pixel - width, x, y, 1);
      if (y < height - 1) enqueue(pixel + width, x, y, 1);
    }
    for (let i = 0; i < edges.length; i++) {
      const { pixel, bgX, bgY, depth } = edges[i];
      const x = pixel % width, y = Math.floor(pixel / width), offset = pixel * 4;
      const dx = Math.sign(x - bgX), dy = Math.sign(y - bgY);
      let foreground = -1, contrast = 0;
      for (let step = 1; step <= radius + 3; step++) {
        const nx = x + dx * step, ny = y + dy * step;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) break;
        const next = ny * width + nx;
        if (visited[next] === 2) break;
        const f = next * 4;
        // This correction targets dark hair and dark clothing; preserve light
        // clothing and skin rather than guessing their foreground colour.
        if (Math.max(data[f], data[f + 1], data[f + 2]) > 155) continue;
        const distance = Math.hypot(data[f] - data[sample], data[f + 1] - data[sample + 1], data[f + 2] - data[sample + 2]);
        if (distance > contrast) { foreground = f; contrast = distance; }
      }
      if (foreground >= 0 && contrast > 80) {
        let numerator = 0, denominator = 0;
        for (let c = 0; c < 3; c++) {
          const direction = data[foreground + c] - data[sample + c];
          numerator += (data[offset + c] - data[sample + c]) * direction;
          denominator += direction * direction;
        }
        const alpha = numerator / denominator;
        let residual = 0;
        for (let c = 0; c < 3; c++) residual += (data[offset + c] - (data[sample + c] + alpha * (data[foreground + c] - data[sample + c]))) ** 2;
        if (alpha > 0 && alpha < 0.95 && Math.sqrt(residual) < 18) {
          for (let c = 0; c < 3; c++) output[offset + c] = Math.round(alpha * data[foreground + c] + (1 - alpha) * target[c]);
        }
      }
      if (depth < radius) {
        if (x > 0) enqueue(pixel - 1, bgX, bgY, depth + 1);
        if (x < width - 1) enqueue(pixel + 1, bgX, bgY, depth + 1);
        if (y > 0) enqueue(pixel - width, bgX, bgY, depth + 1);
        if (y < height - 1) enqueue(pixel + width, bgX, bgY, depth + 1);
      }
    }
  }
  return output;
}

export async function preparePhotoBackground(file: File, options: PhotoBackgroundOptions): Promise<File> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    if (bitmap.width * bitmap.height > 20_000_000) throw new Error("Choose a photo smaller than 20 megapixels for background editing.");
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Background editing is unavailable in this browser.");
    context.drawImage(bitmap, 0, 0);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    image.data.set(replacePhotoBackground(image.data, canvas.width, canvas.height, options));
    context.putImageData(image, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error("Could not update the photo background.")), "image/png"));
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".png", { type: "image/png" });
  } finally { bitmap.close(); }
}
