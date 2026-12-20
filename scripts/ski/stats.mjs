// Dates, seasons, per-region figures, numerals.
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit' });

export const localDate = t => fmt.format(new Date(t * 1000));

export function seasonOf(date) {
  const [y, m] = date.split('-').map(Number);
  const start = m >= 7 ? y : y - 1;
  return `${start}/${String(start + 1).slice(2)}`;
}

export function summarise(days) {
  return {
    days: new Set(days.map(d => d.date)).size,
    runs: days.reduce((s, d) => s + d.runs, 0),
    distance: Math.round(days.reduce((s, d) => s + d.distance, 0)),
    descent: Math.round(days.reduce((s, d) => s + d.descent, 0)),
    highest: Math.max(...days.map(d => d.maxAlt)),
    seasons: [...new Set(days.map(d => seasonOf(d.date)))].sort(),
  };
}

const ROMAN = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
export function toRoman(n) {
  let s = '';
  for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v; }
  return s;
}
