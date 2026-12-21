// Approximate download sizes for the format labels: a hint in whole megabytes, not a promise.

// The poster's JPEG at quality 0.92 with the paper grain, measured: A2 0.178, A1 0.175, 50 × 70 cm 0.18.
export const JPEG_BYTES_PER_PX = 0.18;
// The three embedded font files (FONT_FILES in browser/app.mjs) in base64.
export const FONT_BYTES = 133_624;

/** A JPG's bytes; the PDF is the same JPEG in a small wrapper. */
export const jpegBytes = ({ width, height }) => width * height * JPEG_BYTES_PER_PX;

/** The SVG's bytes: the preview's length (its prints are short object URLs), the fonts, and each print's data URLs.
 *  prints: Map<ridge key, { png, paper }> at scale 2; scales: Map<ridge key, engraving scale>. */
export function svgBytes({ previewLength, prints, scales }) {
  let sum = previewLength + FONT_BYTES;
  for (const [key, p] of prints) sum += (p.png.length + p.paper.length) * ((scales.get(key) ?? 2) / 2) ** 2;
  return sum;
}

export const sizeHint = bytes => (bytes < 1e6 ? 'under 1 MB' : `about ${Math.round(bytes / 1e6)} MB`);
