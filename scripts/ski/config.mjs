// Ski Atlas pipeline settings and the nine regions. Values marked "mockup" are fixed by the
// approved design; other coordinates are village/base stations, checked in the build against
// the prototype's per-activity resort map (build.mjs --check).

export const M_PER_UNIT = 28;          // metres of ground per map unit, every panel
export const CONTOUR_STEP = 50;        // m
export const PANEL_MARGIN_M = 2000;
export const MIN_PANEL_M = 8000;
export const LIFT_CLIMB_MPS = 0.6;
export const LIFT_WINDOW = 8;          // points either side
export const MIN_RUN_DROP_M = 30;
export const GAP_M = 200;
export const GAP_S = 60;
export const TRIM_M = 300;          // trimmed from both ends of every day before drawing
// A day belongs to its nearest resort only if 80% of its track lies within that resort's radius
// (radiusKm, default 5 km; set from the measured spread of the real days plus ~1.5 km).
export const DEFAULT_RESORT_KM = 5;
export const RESORT_SHARE = 0.8;

// peaks: explicit list (Region I, mockup) or 'osm' = highest named OSM peaks inside each panel.
export const regions = [
  {
    id: 'mattertal-saastal', name: 'Mattertal & Saastal', area: 'Valais / Valle d’Aosta',
    resorts: [
      { name: 'Zermatt', lat: 46.0207, lon: 7.7491, radiusKm: 6.5 },          // mockup
      { name: 'Saas-Fee', lat: 46.1081, lon: 7.9277, radiusKm: 7.5 },         // mockup
      { name: 'Breuil-Cervinia', lat: 45.9336, lon: 7.6297, radiusKm: 9 },  // mockup
    ],
    peaks: [ // mockup
      { name: 'Matterhorn', alt: 4478, lat: 45.9764, lon: 7.6586 },
      { name: 'Dufourspitze', alt: 4634, lat: 45.9369, lon: 7.8668 },
      { name: 'Dom', alt: 4545, lat: 46.0939, lon: 7.8586 },
      { name: 'Allalinhorn', alt: 4027, lat: 46.0461, lon: 7.8947 },
      { name: 'Weisshorn', alt: 4506, lat: 46.1013, lon: 7.7161 },
    ],
  },
  {
    id: 'innsbruck', name: 'Innsbruck', area: 'Tirol, Austria',
    resorts: [
      { name: 'Patscherkofel', lat: 47.2306, lon: 11.4103 },
      { name: 'Glungezer', lat: 47.2531, lon: 11.5317 },
      { name: 'Axamer Lizum', lat: 47.1953, lon: 11.3011, radiusKm: 4 },
      { name: 'Stubai Glacier', lat: 46.9960, lon: 11.1200 },
    ],
    peaks: 'osm',
  },
  {
    id: 'trois-vallees', name: 'Les 3 Vallées', area: 'Savoie, France',
    resorts: [{ name: 'Les 3 Vallées', lat: 45.3726, lon: 6.5845, radiusKm: 12 }],
    peaks: 'osm',
  },
  {
    id: 'anniviers', name: 'Val d’Anniviers', area: 'Valais',
    resorts: [
      { name: 'Grimentz', lat: 46.1797, lon: 7.5761, radiusKm: 6 },
      { name: 'Zinal', lat: 46.1500, lon: 7.5920, radiusKm: 7 },            // Sorebois, where Zinal's pistes are
      { name: 'Sierre-Anniviers', lat: 46.2192, lon: 7.5975, radiusKm: 6 }, // St-Luc / Chandolin
    ],
    peaks: 'osm',
  },
  {
    id: 'oberwallis', name: 'Oberwallis', area: 'Valais',
    resorts: [
      { name: 'Leukerbad', lat: 46.3790, lon: 7.6267 },
      { name: 'Lauchernalp', lat: 46.4155, lon: 7.7739 },
      { name: 'Belalp', lat: 46.3712, lon: 7.9688, radiusKm: 4 },
    ],
    peaks: 'osm',
  },
  {
    id: 'gstaad-villars', name: 'Gstaad · Villars · Glacier 3000', area: 'Bern / Vaud',
    resorts: [
      { name: 'Gstaad', lat: 46.4750, lon: 7.2861, radiusKm: 11 },
      { name: 'Villars-Gryon', lat: 46.2989, lon: 7.0547 },
      { name: 'Glacier 3000', lat: 46.3251, lon: 7.2075 },
    ],
    peaks: 'osm',
  },
  {
    id: 'verbier', name: 'Verbier', area: 'Valais',
    resorts: [{ name: 'Verbier · 4 Vallées', lat: 46.0961, lon: 7.2286, radiusKm: 10 }],
    peaks: 'osm',
  },
  {
    id: 'haslital', name: 'Haslital', area: 'Bern',
    resorts: [{ name: 'Meiringen-Hasliberg', lat: 46.7400, lon: 8.2200, radiusKm: 8.5 }],
    peaks: 'osm',
  },
  {
    id: 'praettigau', name: 'Prättigau', area: 'Graubünden',
    resorts: [{ name: 'Fideriser Heuberge', lat: 46.8720, lon: 9.7330 }],
    peaks: 'osm',
  },
];

// Overview map: ground metres per unit, contour interval, and towns named for orientation
// (rank: lower is kept first when labels compete).
export const OVERVIEW_M_PER_UNIT = 500;
export const OVERVIEW_CONTOUR_STEP = 250;
export const OVERVIEW_PAD = { lon: 0.35, lat: 0.2 };   // degrees around all the days
export const OVERVIEW_FADE = { inset: 36, blur: 22 };  // map units
// Phones draw maps at a third of desktop size: their terrain uses wider contour intervals.
export const PHONE_CONTOUR = { panel: 200, overview: 1500, detail: 600 };
export const PHONE_LINE = { width: 0.6, opacity: 0.75 }; // contour stroke on phones (px, opacity)
export const PANEL_FADE = { inset: 40, blur: 22 };        // map units; was 70 / 38
export const OVERVIEW_CITIES = [
  { name: 'Zürich', lat: 47.3769, lon: 8.5417, rank: 1 },
  { name: 'Genève', lat: 46.2044, lon: 6.1432, rank: 2 },
  { name: 'Milano', lat: 45.4642, lon: 9.1900, rank: 3 },
  { name: 'Torino', lat: 45.0703, lon: 7.6869, rank: 4 },
  { name: 'Bern', lat: 46.9480, lon: 7.4474, rank: 5 },
  { name: 'Bolzano', lat: 46.4983, lon: 11.3548, rank: 6 },
];
// Europe locator: the area drawn, its scale, and the terrain zoom it is read from.
export const LOCATOR = { frame: { w: -11, e: 31, s: 35, n: 60 }, mPerUnit: 20000, refLat: 47.5, zoom: 4 };
// Detail map between the overview and Region I: the dense western Swiss cluster, closer up.
// labelPx: map column width (px) at the narrowest desktop layout, for always-on resort labels.
export const DETAIL = {
  id: 'swiss-west', name: 'Western Swiss Alps',
  regions: ['mattertal-saastal', 'anniviers', 'oberwallis', 'gstaad-villars', 'haslital', 'verbier'],
  mPerUnit: 150, zoom: 10, contourStep: 100, pad: { lon: 0.1, lat: 0.06 }, labelPx: 700, phonePx: 375,
  fade: { inset: 40, blur: 24 },
};
