import { join } from 'node:path';
import sharp from 'sharp';

/** Open skyline in a 1000 × 1000 viewBox, before rotating the print. */
export async function ridgeProfile(id) {
  const file = join('public', 'ski', 'ridges', `${id}-silhouette.webp`);
  const { data, info: { width, height } } = await sharp(file)
    .extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });

  // Average three nearby columns to soften the pixel steps. Skip empty
  // columns entirely so the fading slopes never turn into a baseline.
  const step = Math.max(1, Math.round(width / 380));
  const points = [];
  for (let x = step; x + step < width; x += 3 * step) {
    let sum = 0, count = 0;
    for (const col of [x - step, x, x + step]) {
      let y = 0;
      while (y < height && !data[y * width + col]) y++;
      // The paper silhouette extends one pixel above the engraved edge.
      if (y < height) { sum += y + 1; count++; }
    }
    if (count) points.push(`${Math.round(1000 * x / width)},${Math.round(1000 * sum / count / height)}`);
  }
  return points.join(' ');
}
