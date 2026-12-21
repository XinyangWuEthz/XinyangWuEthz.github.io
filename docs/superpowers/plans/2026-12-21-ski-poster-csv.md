# Ski poster CSV import: implementation plan

**Goal:** a Garmin ski activity CSV adds its km and descent to the numbers line of a resort the visitor chooses.

**Architecture:** `days.mjs` reads the totals from the text, `files.mjs` routes `.csv` to it, `dayList.mjs` keeps a row that
counts once it has a date and a resort, `app.mjs` draws the row and composes numbers without tracks.

**Spec:** `docs/superpowers/specs/2026-12-21-ski-poster-csv-design.md`. Executed in one session, tests first.

## Constraints

- `src/lib/atlas/**` imports nothing from Node. Tests use invented numbers.
- Only days, km and descent reach the poster, through `panelNumbers` and `numbersLine`.
- Posters without a CSV stay byte-identical.

## Tasks

- [x] **1. Read the CSV.** `days.mjs`: `totalsFromCsv(text) → { distance, descent } | null` (metres);
  `REASONS.notGarmin = 'not a Garmin ski activity'`. `files.mjs`: `.csv` and `.csv.gz`; `readDays` →
  `{ days: [], reason: null, totals }`; `activityNumber(name) → string | null` (nine digits or more).
  Tests: `days.test.mjs`, `files.test.mjs`.
- [x] **2. Keep it in the list.** `dayList.mjs`: rows `{ …, totals }`; `place(id, { date, resortId })`; `days()` holds
  such a row only with both, as `{ id, date, resorts, totals }`, with an id that changes with the date (the map memo
  keys on it). The same activity number: the track wins, in either order. Test: `day-list.test.mjs`.
- [x] **3. Compose and draw.** `tracks.mjs`: `amounts({ km, m }) → { km, m }` strings, used by `numbersLine`. `app.mjs`:
  lines and legend from days with tracks only, numbers from all; `csvChoices(row, picks) → { options, chosen, needs }`;
  the row with its date field and menu. Tests: `tracks.test.mjs`, `make-app.test.mjs`.
- [x] **4. Page and README.** `Days.astro` copy, `accept`, row styles; README. Test: `make-page.test.mjs`.
- [x] **5. Names on the maps** (asked for during the work). `renamed(picks, names)` in `app.mjs`, fields in `Picker.astro`;
  the map memo keys on the names. Tests: `make-app.test.mjs`, `make-page.test.mjs`.
- [x] **6. Verify.** Build, whole suite, then the page in a browser with an invented CSV.

## Review focus

- A year half typed in the date field (`0002-01-12`) must not count as a date.
- A lap table of another sport must be refused.
- A date changed later must change the days counted.
- The chosen resort's chip removed: the row keeps its resort, the poster drops it.
- A GPX of the same activity that matches no resort must not push out the CSV.
