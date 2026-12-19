// Activity -> nearest configured resort, by the median point of its track.
import { MAX_RESORT_KM } from './config.mjs';
import { haversineM } from './segments.mjs';

const median = xs => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };

export function assignResort(activityId, points, regions) {
  const c = { lon: median(points.map(p => p.lon)), lat: median(points.map(p => p.lat)) };
  let best = null;
  for (const r of regions) for (const res of r.resorts) {
    const km = haversineM(c, res) / 1000;
    if (!best || km < best.km) best = { km, regionId: r.id, resort: res.name };
  }
  if (best.km > MAX_RESORT_KM) {
    throw new Error(`Activity ${activityId}: nearest resort ${best.resort} is ${best.km.toFixed(1)} km away (limit ${MAX_RESORT_KM} km)`);
  }
  return { regionId: best.regionId, resort: best.resort };
}
