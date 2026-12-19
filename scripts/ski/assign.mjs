// Activity -> nearest configured resort, by the median point of its track; refused unless
// RESORT_SHARE of the track lies within that resort's radius (a new resort nearby must not be
// silently merged into a configured one).
import { DEFAULT_RESORT_KM, RESORT_SHARE } from './config.mjs';
import { haversineM } from '../../src/lib/atlas/segments.mjs';

const median = xs => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };

export function assignResort(activityId, points, regions) {
  const c = { lon: median(points.map(p => p.lon)), lat: median(points.map(p => p.lat)) };
  let best = null;
  for (const r of regions) for (const res of r.resorts) {
    const km = haversineM(c, res) / 1000;
    if (!best || km < best.km) best = { km, regionId: r.id, resort: res.name, ref: res };
  }
  const radius = best.ref.radiusKm ?? DEFAULT_RESORT_KM;
  const share = points.filter(p => haversineM(p, best.ref) / 1000 <= radius).length / points.length;
  if (share < RESORT_SHARE) {
    throw new Error(`Activity ${activityId}: nearest resort ${best.resort} is ${best.km.toFixed(1)} km away; `
      + `only ${Math.round(share * 100)}% of the track lies within its ${radius} km radius. Add the resort to scripts/ski/config.mjs.`);
  }
  return { regionId: best.regionId, resort: best.resort };
}
