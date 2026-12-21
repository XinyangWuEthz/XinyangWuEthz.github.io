// The dropped files and the ski days in them: read one at a time, matched to resorts, listed with what became of
// each. A Garmin CSV has only numbers (totals): it is a day once the visitor has set its date and resort. No DOM:
// app.mjs draws the rows and turns the days into picks.
import { isTrackFile, readDays, activityNumber } from './files.mjs';
import { REASONS, isDuplicate } from '../days.mjs';
import { matchDay } from '../match.mjs';
import { prepareDay, compactDay } from '../tracks.mjs';

const sameActivity = (a, b) => activityNumber(a) !== null && activityNumber(a) === activityNumber(b);
const pause = () => new Promise(resolve => setTimeout(resolve, 0));   // lets the page update between files

/** Order selected resorts by their first listed day. Keep picks without a day in their original slots. */
export function orderDayPicks(picks, days) {
  const resorts = new Set(days.flatMap(d => d.resorts));
  const byId = new Map(picks.map(p => [p.id, p]));
  const ordered = [...resorts].map(id => byId.get(id)).filter(Boolean);
  let i = 0;
  return picks.map(p => resorts.has(p.id) ? ordered[i++] : p);
}

/** resorts(): Promise<resort[]>, the index once it has loaded. onChange(): after every change. */
export function dayList({ resorts, onChange, initialOrder = 'file' }) {
  let rows = [];            // { id, file, date?, resortIds, options, reason?, day? | totals? }
  let order = initialOrder;
  let ignored = 0;          // files of other kinds (a dropped folder is full of them)
  let progress = null;      // { done, total } while files are read
  let nextId = 1, generation = 0;
  let turn = Promise.resolve();

  const addRow = row => rows.push({ id: nextId++, resortIds: [], options: [], ...row });

  // Keep rejected files in their slots for both date sorting and manual moves.
  function setDayOrder(items) {
    let i = 0;
    rows = rows.map(r => r.reason ? r : items[i++]);
  }

  // Unplaced CSVs with no date come last in either date order.
  function sortRows() {
    if (order === 'custom') return;
    if (order === 'file') { rows.sort((a, b) => a.id - b.id); return; }
    const items = rows.filter(r => !r.reason);
    items.sort((a, b) => {
      if (a.date === b.date) return a.id - b.id;
      if (!a.date || !b.date) return a.date ? -1 : 1;
      return (a.date < b.date ? -1 : 1) * (order === 'oldest' ? 1 : -1);
    });
    setDayOrder(items);
  }

  // A drag lands in the target's original slot. Shift the intervening days only once.
  function moveDay(id, { step, targetId }) {
    const items = rows.filter(r => !r.reason);
    const from = items.findIndex(r => r.id === id);
    const to = step ? from + step : items.findIndex(r => r.id === targetId);
    if (from < 0 || !items[to] || from === to) return;
    const [moving] = items.splice(from, 1);
    items.splice(to, 0, moving);
    setDayOrder(items);
    order = 'custom';
    onChange();
  }

  function addDay(file, day, index) {
    if (isDuplicate(day, rows.flatMap(r => r.day ?? []))) return addRow({ file, date: day.date, reason: REASONS.duplicate });
    const prepared = prepareDay(day), { ids, options } = matchDay(prepared.trimmed, index);
    if (!ids.length) return addRow({ file, date: day.date, reason: REASONS.noResort });
    // its recording says more than a CSV of the same activity: that one is listed again, as a copy
    const copies = rows.filter(r => r.totals && sameActivity(r.file, file));
    rows = rows.filter(r => !copies.includes(r));
    addRow({ file, date: day.date, resortIds: ids, options, day: compactDay(prepared) });
    for (const copy of copies) addRow({ file: copy.file, reason: REASONS.duplicate });
  }

  function addTotals(file, totals) {
    if (rows.some(r => !r.reason && sameActivity(r.file, file))) return addRow({ file, reason: REASONS.duplicate });
    return addRow({ file, date: null, totals });
  }

  async function readAll(files, mine) {
    let index;
    try { index = await resorts(); } catch {
      if (mine === generation) { progress = null; onChange(); }   // the page says why
      return;
    }
    for (const file of files) {
      if (mine !== generation) return;   // cleared meanwhile
      const { days, reason, totals } = await readDays(file);
      if (mine !== generation) return;
      if (reason) addRow({ file: file.name, reason });
      if (totals) addTotals(file.name, totals);
      for (const day of days) addDay(file.name, day, index);
      progress.done++;
      onChange();
      await pause();
    }
    if (mine === generation && progress?.done === progress?.total) { progress = null; sortRows(); onChange(); }
  }

  return {
    /** Reads files after those already waiting. */
    add(files) {
      const tracks = files.filter(f => f.unfinished || isTrackFile(f.name)), mine = generation;
      ignored += files.length - tracks.length;
      if (tracks.length) progress = { done: progress?.done ?? 0, total: (progress?.total ?? 0) + tracks.length };
      onChange();
      if (!tracks.length) return Promise.resolve();
      const done = turn.then(() => readAll(tracks, mine));
      turn = done.catch(() => {});
      return done;
    },
    order: () => order,
    sortBy(value) {
      if (!['oldest', 'newest', 'file'].includes(value)) return;
      order = value;
      sortRows();
      onChange();
    },
    move(id, step) {
      if (step === -1 || step === 1) moveDay(id, { step });
    },
    moveTo(id, targetId) { moveDay(id, { targetId }); },
    remove(id) { rows = rows.filter(r => r.id !== id); onChange(); },
    /** Drops every row and stops a read under way. */
    clear() { generation++; rows = []; order = initialOrder; ignored = 0; progress = null; onChange(); },
    /** Moves a day to another of the resorts that hold it. */
    setResort(id, resortId) {
      const r = rows.find(row => row.id === id);
      if (!r?.options.includes(resortId)) return;
      r.resortIds = [resortId];
      onChange();
    },
    /** Sets the date and the resort of a CSV's numbers; null for one not known yet. */
    place(id, { date, resortId }) {
      const r = rows.find(row => row.id === id);
      if (!r?.totals) return;
      r.date = date;
      r.resortIds = resortId ? [resortId] : [];
      sortRows();
      onChange();
    },
    rows: () => rows.map(({ day, ...row }) => ({ ...row })),
    /** Compact days (tracks.mjs) with id and resorts, as posterSvg takes them; a placed CSV has only its totals. */
    days: () => rows.filter(r => r.day || (r.totals && r.date && r.resortIds.length)).map(r => (r.day
      ? { ...r.day, id: r.id, resorts: r.resortIds }
      : { id: `${r.id}@${r.date}`, date: r.date, resorts: r.resortIds, totals: r.totals })),
    ignored: () => ignored,
    busy: () => (progress ? { ...progress } : null),
  };
}
