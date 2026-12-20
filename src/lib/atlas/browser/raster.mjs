// PNG output for the browser: a pure size cap, an RGBA -> PNG data URL encoder that runs in a
// worker, and SVG -> PNG Blob on the main thread. Browser globals are touched only inside functions.

// Largest PNG the device can be trusted to build: phones (coarse pointer) get a lower cap.
export const maxPixels = () => matchMedia('(pointer: coarse)').matches ? 16_000_000 : 36_000_000;

// Scale width x height down, proportionally and to whole pixels, until it fits maxPixels.
export function pngSize(w, h, { maxPixels: cap }) {
  if (w * h <= cap) return { width: w, height: h };
  const k = Math.sqrt(cap / (w * h));
  return { width: Math.floor(w * k), height: Math.floor(h * k) };
}

const bytesToBase64 = bytes => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// encodePng for renderMap: { width, height, rgba } -> Promise<'data:image/png;base64,...'>. DOM-free.
export async function browserPng({ width, height, rgba }) {
  const canvas = new OffscreenCanvas(width, height);
  const px = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  canvas.getContext('2d').putImageData(new ImageData(px, width, height), 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return `data:image/png;base64,${bytesToBase64(new Uint8Array(await blob.arrayBuffer()))}`;
}

// Main thread: SVG markup -> image Blob (PNG, or `type` such as image/jpeg at `quality`) of exactly width x height.
// The SVG needs width/height (or a viewBox) and may embed fonts and images as data URLs.
export async function rasterise(svg, width, height, { type = 'image/png', quality } = {}) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(img, 0, 0, width, height);
    return await new Promise((resolve, reject) =>
      canvas.toBlob(b => b ? resolve(b) : reject(new Error('image encoding failed (canvas too large?)')), type, quality));
  } finally {
    URL.revokeObjectURL(url);
  }
}
