// Drawing constants shared by the build pipeline and the browser tool. Nothing personal lives here.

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
export const OVERVIEW_M_PER_UNIT = 500;
export const OVERVIEW_CONTOUR_STEP = 250;
export const OVERVIEW_PAD = { lon: 0.35, lat: 0.2 };   // degrees around all the days
export const OVERVIEW_FADE = { inset: 36, blur: 22 };  // map units
export const PHONE_CONTOUR = { panel: 200, overview: 1500, detail: 600 };
export const PHONE_LINE = { width: 0.6, opacity: 0.75 }; // contour stroke on phones (px, opacity)
export const PANEL_FADE = { inset: 40, blur: 22 };        // map units; was 70 / 38

export const PALETTE = {
  paper: '#FBFAF7', ink: '#1B1D21', klein: '#1237B0', vermilion: '#B43521',
  pencil: '#D0D0CA', lift: '#9A9A95',
};
// European piste convention for every resort; freeride/unknown are drawn thinner.
export const PISTE_COLOURS = {
  easy: '#1237B0', intermediate: '#B43521', advanced: '#1B1D21', freeride: '#9A9A95', unknown: '#9A9A95',
};
