# Ski poster: numbers from a Garmin activity CSV

Status: approved 2026-12-21. Size: small change.

## Intent

The owner wants the ski poster (`/ski/make/`) to import CSV files. The CSV in question is what Garmin Connect exports for
one ski activity: a row per run and a summary row, with distance, descent, times and speeds. It has no coordinates, no
date and no resort name. So it can fill the numbers line under a resort ("1 DAY · 7.5 KM · 1 900 M") but cannot draw
runs or find the resort. The reason for wanting it was not stated.

## Goals

- Drop or choose Garmin activity CSVs with the other files; read in the browser, never uploaded.
- The visitor sets the date and the resort of each on its row in the list. Then its numbers are on the poster.
- What the CSV puts on the poster is the statistics shown today and nothing else (the owner's decision): days, km and
  metres of descent, in the existing numbers line and its style. Speed, heart rate, times and calories stay off.
- A CSV that is not a Garmin ski activity is listed with the reason, never dropped silently.

## Non-goals

- Lists of days (Garmin's or Strava's activity list), CSVs of track points, the owner's own Atlas on `/ski`.
- Remembering rows across a reload, as for GPX and FIT days.

## Anti-goals

- No day counted twice when its GPX or FIT is dropped too.
- No guessed date: the file's own timestamp is when it was downloaded.
- Posters without a CSV stay byte-identical.
- The repository is public: tests use invented numbers, never the owner's export.

## Approaches

Reading the columns:

- **By position, checked by the sums (proposed).** Distance is column 4 and descent column 5. The file is accepted
  only if both columns' runs add up to the last row, within 1 %. No header is read, so the export's language does not
  matter as long as the order is the same in every language. Known only from one Chinese export; an export in another
  order fails the check and is refused, not misread.
- By header name. Clearer, but every Garmin language needs its own list, and only the Chinese names are known.

Choosing the resort:

- **From the resorts already on the poster (proposed).** The row has a menu of the chips; others are added with the
  search box first, as today.
- A second search box in every row, over all 3807 resorts. Saves a step, costs a second combobox to build and keep.

## Design

- `days.mjs` gets `totalsFromCsv(text)` → `{ distance, descent }` in metres, or null. It handles quoted cells, a BOM,
  and both `1,102.5` and `1.102,5`; the sums decide which reading is right.
- The file does not name its units. Descent ÷ distance does: about 100 to 300 in m/km, over 500 in ft/mi. Above 400 it
  is read as feet and miles.
- `files.mjs` also accepts `.csv` and `.csv.gz`; the input's `accept` gets `.csv`. Unusable CSVs say "not a Garmin ski
  activity".
- A CSV's row shows its numbers, a date field and the resort menu. With one resort on the poster it is preselected.
  Until both are set the row says what is missing and the day is not on the poster.
- Such a day has totals and no track. Its map keeps its coloured pistes and the legend gains nothing, unless the map
  also has GPX or FIT days. Its numbers are added to theirs.
- The numbers go through the existing `panelNumbers` and `numbersLine`, so rounding and wording are the same as for a FIT
  day. The poster-wide statistics row does not change.
- The same activity number in the file names (`activity_123.csv` with `activity_123.gpx` or `123_ACTIVITY.fit`), in
  either order: the track is kept and the CSV is listed as "already added".
- Two CSVs with the same activity number: the second is "already added".
- Removing a chip, "Clear all" and the nine-resort limit work as for other days.
- The drop area's text and the README name CSV and say it adds numbers only.

## Names on the maps (added while building)

The owner asked that the title and the other prominent words can be changed. The title already could. Under it there is
now a field per resort; what is written replaces the resort's name in the caption, on the map's label and in the
default title. An emptied field returns to the resort's own name. Mountain names, the statistics and the legend are
data and stay as they are (the builder's reading of "prominent"; the owner was told and can ask for more).

## Left to the builder

Row layout on phones, exact wording, and tests at each level (`days`, `files`, `day-list`, `make-app`, `make-page`).

## Where it is built

On a new branch from `ski-poster-day-fixes`, which changes the same files and is not merged yet. The uncommitted Atlas
changes in the main checkout are not touched.
