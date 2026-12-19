// Read one Garmin FIT file into positioned points plus session descent.
import fs from 'node:fs';
import path from 'node:path';
import FitParserMod from 'fit-file-parser';

const FitParser = FitParserMod.default || FitParserMod;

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
  return { id: path.basename(file).replace(/_ACTIVITY\.fit$/, ''), points, descent: (data.sessions || [])[0]?.total_descent ?? 0 };
}
