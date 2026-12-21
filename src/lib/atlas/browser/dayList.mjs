// The dropped files and the ski days in them: read one at a time, matched to resorts, listed with what became of
// each. No DOM: app.mjs draws the rows and turns the days into picks.
import { isTrackFile, readDays } from './files.mjs';
import { REASONS, isDuplicate } from '../days.mjs';
import { matchDay } from '../match.mjs';
import { prepareDay, compactDay } from '../tracks.mjs';

const pause = () => new Promise(resolve => setTimeout(resolve, 0));   // lets the page update between files

/** resorts(): Promise<resort[]>, the index once it has loaded. onChange(): after every change. */
export function dayList({ resorts, onChange }) {
  let rows = [];            // { id, file, date?, resortIds, options, reason?, day? } in the order read
  let ignored = 0;          // files of other kinds (a dropped folder is full of them)
  let progress = null;      // { done, total } while files are read
  let nextId = 1, generation = 0;
  let turn = Promise.resolve();

  const addRow = row => rows.push({ id: nextId++, resortIds: [], options: [], ...row });

  function addDay(file, day, index) {
    if (isDuplicate(day, rows.flatMap(r => r.day ?? []))) return addRow({ file, date: day.date, reason: REASONS.duplicate });
    const prepared = prepareDay(day), { ids, options } = matchDay(prepared.trimmed, index);
    if (!ids.length) return addRow({ file, date: day.date, reason: REASONS.noResort });
    return addRow({ file, date: day.date, resortIds: ids, options, day: compactDay(prepared) });
  }

  async function readAll(files, mine) {
    let index;
    try { index = await resorts(); } catch {
      if (mine === generation) { progress = null; onChange(); }   // the page says why
      return;
    }
    for (const file of files) {
      if (mine !== generation) return;   // cleared meanwhile
      const { days, reason } = await readDays(file);
      if (mine !== generation) return;
      if (reason) addRow({ file: file.name, reason });
      for (const day of days) addDay(file.name, day, index);
      progress.done++;
      onChange();
      await pause();
    }
    if (mine === generation && progress?.done === progress?.total) { progress = null; onChange(); }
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
    remove(id) { rows = rows.filter(r => r.id !== id); onChange(); },
    /** Drops every row and stops a read under way. */
    clear() { generation++; rows = []; ignored = 0; progress = null; onChange(); },
    /** Moves a day to another of the resorts that hold it. */
    setResort(id, resortId) {
      const r = rows.find(row => row.id === id);
      if (!r?.options.includes(resortId)) return;
      r.resortIds = [resortId];
      onChange();
    },
    rows: () => rows.map(({ day, ...row }) => ({ ...row })),
    /** Compact days (tracks.mjs) with id and resorts, as posterSvg takes them. */
    days: () => rows.filter(r => r.day).map(r => ({ ...r.day, id: r.id, resorts: r.resortIds })),
    ignored: () => ignored,
    busy: () => (progress ? { ...progress } : null),
  };
}
