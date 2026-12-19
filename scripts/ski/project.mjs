// Local equirectangular projection: lon/lat <-> map units (x east, y south).
import { M_PER_UNIT } from './config.mjs';

const M_PER_DEG_LAT = 110574;

// mPerUnit: ground metres per unit (panels use M_PER_UNIT); refLat: latitude where east-west
// distances are true (defaults to the origin's; the overview uses its middle latitude).
export function makeProjection(origin, mPerUnit = M_PER_UNIT, refLat = origin.lat) {
  const mLon = 111320 * Math.cos(refLat * Math.PI / 180);
  return {
    toXY: (lon, lat) => [(lon - origin.lon) * mLon / mPerUnit, (origin.lat - lat) * M_PER_DEG_LAT / mPerUnit],
    toLonLat: (x, y) => [origin.lon + x * mPerUnit / mLon, origin.lat - y * mPerUnit / M_PER_DEG_LAT],
  };
}
