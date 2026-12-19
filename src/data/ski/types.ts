// Shape of src/data/ski/atlas.json, written by scripts/ski/build.mjs.
export type Panel = {
  id: string;
  w: number;
  h: number;
  terrain: string;
  runs: string[];
  lifts: string[];
  peaks: { name: string; alt: number; x: number; y: number }[];
  resorts: { name: string; x: number; y: number }[];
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
