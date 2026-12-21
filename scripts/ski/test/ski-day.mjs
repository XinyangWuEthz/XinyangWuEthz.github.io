// Synthetic ski days for the tests: never real recordings.

/** Laps of a lift (+400 m in 300 s) and a run (−400 m in 400 s), one point every 5 s; about 1.1 km north and back. */
export function skiPoints({ lon = 7.7, lat = 46, t0 = Date.UTC(2026, 0, 12, 9) / 1000, laps = 2 } = {}) {
  const pts = [];
  for (let lap = 0; lap < laps; lap++) {
    const t = t0 + lap * 700;
    for (let k = 0; k < 60; k++) pts.push({ lon, lat: lat + k / 60 * 0.01, alt: 2000 + k / 60 * 400, t: t + k * 5 });
    for (let k = 0; k < 80; k++) pts.push({ lon: lon + 0.001, lat: lat + 0.01 - k / 80 * 0.01, alt: 2400 - k / 80 * 400, t: t + 300 + k * 5 });
  }
  return pts;
}

/** The points as GPX text; `type` is the track's <type>, left out when undefined. */
export function gpx(points, type) {
  const trkpt = p => `<trkpt lat="${p.lat}" lon="${p.lon}">`
    + (p.alt === undefined ? '' : `<ele>${p.alt}</ele>`)
    + (p.t === undefined ? '' : `<time>${new Date(p.t * 1000).toISOString()}</time>`) + '</trkpt>';
  return `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="test"><metadata><name>x</name></metadata>`
    + `<trk><name>Day</name>${type === undefined ? '' : `<type>${type}</type>`}<trkseg>${points.map(trkpt).join('\n')}</trkseg></trk></gpx>`;
}
