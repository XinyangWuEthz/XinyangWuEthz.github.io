// Shape of src/data/ski/atlas.json, written by scripts/ski/build.mjs.
/** Where a label sits relative to its symbol: right, left, below (centred, running right, running left). */
export type Side = "r" | "l" | "b" | "br" | "bl";

export type Panel = {
  id: string;
  w: number;
  h: number;
  terrain: string;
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
  stats: { days: number; runs: number; descent: number; highest: number; seasons: string[] };
  panels: Panel[];
};

export type Atlas = {
  firstMonth: string;
  maxPanelW: number;
  totals: { days: number; regions: number; resorts: number; descent: number; highest: number };
  regions: Region[];
};

export const M_PER_UNIT = 28;

/** 211405 -> "211 405" with a thin space. */
export const fmt = (n: number) => n.toLocaleString("en-US").replace(/,/g, "\u2009");
