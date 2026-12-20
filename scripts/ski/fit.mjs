// Read one Garmin FIT file into positioned points and ski session totals.
import fs from 'node:fs';
import path from 'node:path';
import FitParserMod from 'fit-file-parser';

const FitParser = FitParserMod.default || FitParserMod;

// A recording can start with an empty session. The watch's ski distance
// covers the runs before any trimming or simplification for the maps.
export function skiTotals(sessions = []) {
  let distance = 0, descent = 0;
  for (const session of sessions) {
    if (session.sport && session.sport !== 'alpine_skiing') continue;
    distance += session.total_distance ?? 0;
    descent += session.total_descent ?? 0;
  }
  return { distance, descent };
}

export async function readActivity(file) {
  const data = await new Promise((resolve, reject) => {
    new FitParser({ force: true, lengthUnit: 'm', mode: 'list' })
      .parse(fs.readFileSync(file), (err, d) => (err ? reject(err) : resolve(d)));
  });
  const points = (data.records || [])
    .filter(r => r.position_lat != null && r.position_long != null)
    .map(r => ({
      lon: r.position_long, lat: r.position_lat,
      alt: r.enhanced_altitude ?? r.altitude ?? 0,
      t: Math.round(new Date(r.timestamp).getTime() / 1000),
    }));
  if (!points.length) return null;
  return { id: path.basename(file).replace(/_ACTIVITY\.fit$/, ''), points, ...skiTotals(data.sessions) };
}
