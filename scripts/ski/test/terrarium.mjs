// Test helper: Terrarium tiles for any z from an elevation function of lon/lat.
// Returns getTile(tx, ty, z) → RGBA bytes, the format summitGrid and boxSummit read.
export function terrariumTiles(f) {
  return (tx, ty, z) => {
    const n = 256 * 2 ** z, d = new Uint8Array(256 * 256 * 4);
    for (let py = 0; py < 256; py++) for (let px = 0; px < 256; px++) {
      const lon = (tx * 256 + px + 0.5) / n * 360 - 180;
      const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (ty * 256 + py + 0.5) / n))) * 180 / Math.PI;
      const v = f(lon, lat) + 32768, k = (py * 256 + px) * 4;
      d.set([Math.floor(v / 256), Math.floor(v) % 256, Math.floor((v % 1) * 256), 255], k);
    }
    return d;
  };
}
