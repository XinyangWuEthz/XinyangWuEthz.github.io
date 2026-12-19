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
export const ALT_TOLERANCE_M = 50;     // above the highest lift station
export const GAP_M = 200;
export const GAP_S = 60;
export const MAX_RESORT_KM = 15;

// peaks: explicit list (Region I, mockup) or 'osm' = highest named OSM peaks inside each panel.
export const regions = [
  {
    id: 'mattertal-saastal', name: 'Mattertal & Saastal', area: 'Valais / Valle d’Aosta',
    maxLiftAlt: 3883, // Matterhorn Glacier Paradise
    resorts: [
      { name: 'Zermatt', lat: 46.0207, lon: 7.7491 },          // mockup
      { name: 'Saas-Fee', lat: 46.1081, lon: 7.9277 },         // mockup
      { name: 'Breuil-Cervinia', lat: 45.9336, lon: 7.6297 },  // mockup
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
    maxLiftAlt: 3210, // Stubai Glacier, Schaufeljoch
    resorts: [
      { name: 'Patscherkofel', lat: 47.2306, lon: 11.4103 },
      { name: 'Glungezer', lat: 47.2531, lon: 11.5317 },
      { name: 'Axamer Lizum', lat: 47.1953, lon: 11.3011 },
      { name: 'Stubai Glacier', lat: 46.9960, lon: 11.1200 },
    ],
    peaks: 'osm',
  },
  {
    id: 'trois-vallees', name: 'Les 3 Vallées', area: 'Savoie, France',
    maxLiftAlt: 3230, // Val Thorens
    resorts: [{ name: 'Les 3 Vallées', lat: 45.3726, lon: 6.5845 }],
    peaks: 'osm',
  },
  {
    id: 'anniviers', name: 'Val d’Anniviers', area: 'Valais',
    maxLiftAlt: 3000, // Bella Tola / Corne de Sorebois area
    resorts: [
      { name: 'Grimentz', lat: 46.1797, lon: 7.5761 },
      { name: 'Zinal', lat: 46.1347, lon: 7.6264 },
      { name: 'Sierre-Anniviers', lat: 46.2192, lon: 7.5975 }, // St-Luc / Chandolin
    ],
    peaks: 'osm',
  },
  {
    id: 'oberwallis', name: 'Oberwallis', area: 'Valais',
    maxLiftAlt: 3111, // Lauchernalp, Hockenhorngrat
    resorts: [
      { name: 'Leukerbad', lat: 46.3790, lon: 7.6267 },
      { name: 'Lauchernalp', lat: 46.4155, lon: 7.7739 },
      { name: 'Belalp', lat: 46.3712, lon: 7.9688 },
    ],
    peaks: 'osm',
  },
  {
    id: 'gstaad-villars', name: 'Gstaad · Villars · Glacier 3000', area: 'Bern / Vaud',
    maxLiftAlt: 2971, // Glacier 3000, Scex Rouge
    resorts: [
      { name: 'Gstaad', lat: 46.4750, lon: 7.2861 },
      { name: 'Villars-Gryon', lat: 46.2989, lon: 7.0547 },
      { name: 'Glacier 3000', lat: 46.3251, lon: 7.2075 },
    ],
    peaks: 'osm',
  },
  {
    id: 'verbier', name: 'Verbier', area: 'Valais',
    maxLiftAlt: 3330, // Mont Fort
    resorts: [{ name: 'Verbier · 4 Vallées', lat: 46.0961, lon: 7.2286 }],
    peaks: 'osm',
  },
  {
    id: 'haslital', name: 'Haslital', area: 'Bern',
    maxLiftAlt: 2250, // Hasliberg, Planplatten / Alpen tower
    resorts: [{ name: 'Meiringen-Hasliberg', lat: 46.7400, lon: 8.2200 }],
    peaks: 'osm',
  },
  {
    id: 'praettigau', name: 'Prättigau', area: 'Graubünden',
    maxLiftAlt: 2260, // Fideriser Heuberge
    resorts: [{ name: 'Fideriser Heuberge', lat: 46.9400, lon: 9.7600 }],
    peaks: 'osm',
  },
];
