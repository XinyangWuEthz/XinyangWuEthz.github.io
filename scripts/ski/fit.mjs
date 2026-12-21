// Read one Garmin FIT file into positioned points and ski session totals.
import fs from 'node:fs';
import path from 'node:path';
import FitParserMod from 'fit-file-parser';
import { pointsFromFit, skiTotals } from '../../src/lib/atlas/days.mjs';

export { skiTotals };

const FitParser = FitParserMod.default || FitParserMod;

export async function readActivity(file) {
  const data = await new Promise((resolve, reject) => {
    new FitParser({ force: true, lengthUnit: 'm', mode: 'list' })
      .parse(fs.readFileSync(file), (err, d) => (err ? reject(err) : resolve(d)));
  });
  const points = pointsFromFit(data);
  if (!points.length) return null;
  return { id: path.basename(file).replace(/_ACTIVITY\.fit$/, ''), points, ...skiTotals(data.sessions) };
}
