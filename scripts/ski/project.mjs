// Local equirectangular projection: lon/lat <-> map units (x east, y south).
import { M_PER_UNIT } from './config.mjs';

const M_PER_DEG_LAT = 110574;

export function makeProjection(origin) {
  const mLon = 111320 * Math.cos(origin.lat * Math.PI / 180);
  return {
    toXY: (lon, lat) => [(lon - origin.lon) * mLon / M_PER_UNIT, (origin.lat - lat) * M_PER_DEG_LAT / M_PER_UNIT],
    toLonLat: (x, y) => [origin.lon + x * M_PER_UNIT / mLon, origin.lat - y * M_PER_UNIT / M_PER_DEG_LAT],
  };
}
