// The artist's print is keyed by region id. Everything that changes between
// ski days (even the order of the prints) is computed from the current atlas.
/** @param {import("../../data/ski/types").Region[]} regions */
export function ridgeLayout(regions) {
  const days = regions.map(r => r.stats.days);
  const daily = regions.map(({ stats }) => stats.days ? stats.descent / stats.days : 0);
  const dailyKm = regions.map(({ stats }) => stats.days ? (stats.distance ?? 0) / (1000 * stats.days) : 0);
  const heights = regions.map(r => r.stats.highest);
  const maxDays = Math.max(1, ...days);
  const maxDaily = Math.max(1, ...daily);
  const maxDailyKm = Math.max(0, ...dailyKm) || 1;
  // The panorama shows the upper part of the terrain. Start below the
  // lowest recorded high point so that its ridge still has a visible face.
  const foot = regions.length ? Math.min(...heights) * 0.6 : 0;
  const span = Math.max(1, Math.max(...heights) - foot);
  const preferred = regions.findIndex(r => r.id === "mattertal-saastal");
  const featured = preferred >= 0 ? preferred : heights.indexOf(Math.max(...heights));

  // Allocate more room to tall and frequently visited mountains. Keep the
  // same horizontal positions across views, even when the heights change.
  const weights = daily.map((d, i) => 1 + 1.75 * ((days[i] / maxDays) ** 2 + (d / maxDaily) ** 2));
  return regions.map((region, i) => {
    const descent = daily[i] / maxDaily;
    const distance = dailyKm[i] / maxDailyKm;
    const highest = (heights[i] - foot) / span;
    // Each print fades at the sides. Let neighbouring foothills overlap,
    // but keep the dark part clear of the adjacent summit labels.
    const weight = weights[i];
    const neighbour = Math.min(weights[i - 1] ?? weight, weights[i + 1] ?? weight);
    const width = Math.min(2.3, 1.1 * (1 + neighbour / weight));
    return { region, mean: Math.round(daily[i]), dailyKm: dailyKm[i], descent, distance, highest, weight, width, featured: i === featured };
  });
}
