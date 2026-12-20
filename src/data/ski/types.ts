// Shape of src/data/ski/atlas.json, written by scripts/ski/build.mjs.
/** Where a label sits relative to its symbol: right, left, below (centred, running right, running left). */
export type Side = "r" | "l" | "b" | "br" | "bl" | "t" | "tr" | "tl";

export type Panel = {
  id: string;
  w: number;
  h: number;
  terrain: string;
  terrainPhone: string;
  tracks: string;
  peaks: { name: string; alt: number; x: number; y: number; side: Side }[];
  resorts: { name: string; x: number; y: number; side: Side }[];
};

export type Region = {
  id: string;
  numeral: string;
  name: string;
  area: string;
  resorts: string[];
  stats: { days: number; runs: number; distance: number; descent: number; highest: number; seasons: string[] };
  panels: Panel[];
};

export type Overview = {
  w: number;
  h: number;
  mPerUnit: number;
  locatorAspect: number;
  terrain: string;
  terrainPhone: string;
  tracks: string;
  locator: string;
  /** x, y: desktop position; mx, my: phone position. */
  regions: { id: string; numeral: string; x: number; y: number; mx: number; my: number }[];
  resorts: { name: string; x: number; y: number }[];
  cities: { name: string; x: number; y: number; side: Side }[];
  /** Outline of the detail map's area, in overview units. */
  detailBox: { x: number; y: number; w: number; h: number };
};

export type MapTotals = {
  days: number;
  regions: number;
  resorts: number;
  distance: number;
  descent: number;
  highest: number;
};

export type Detail = {
  id: string;
  name: string;
  regions: string[];
  totals: MapTotals;
  w: number;
  h: number;
  mPerUnit: number;
  labelPxPerUnit: number;
  phonePxPerUnit: number;
  terrain: string;
  terrainPhone: string;
  tracks: string;
  /** side null: label shown on hover or tap only. */
  resorts: { name: string; regionId: string; x: number; y: number; side: Side | null; phoneSide: Side | null }[];
};

export type Atlas = {
  firstMonth: string;
  maxPanelW: number;
  overview: Overview;
  detail: Detail;
  totals: MapTotals;
  regions: Region[];
};

export const M_PER_UNIT = 28;

/** Separate thousands with a thin space and keep optional decimal places. */
export const fmt = (n: number, digits?: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace(/,/g, "\u2009");
