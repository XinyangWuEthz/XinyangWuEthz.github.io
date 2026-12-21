# Ski poster: edit the words on the poster itself

Status: approved in conversation 2026-12-21. Size: small change.

## Intent

The owner wants to change the poster's title where it stands, on the preview at the right, and then asked for the same
for all other text, with the "Names on the maps" fields removed from the left column.

## Design

- Clicking a text on the preview opens an input over it, in the same font, size and place. Enter or clicking elsewhere
  keeps the text, Escape brings the previous one back, and an emptied text returns to the one the poster writes itself.
  Small print is edited at a readable size. The texts can also be reached and opened with the keyboard.
- Editable: the title, the statistics, the mountains in the band, the numerals, and on each map the name, the line under
  it, the resort and peak labels and the scale's label; the legend.
- Not editable: the data credit. OpenStreetMap's licence (ODbL) requires it on every copy.
- The Title field on the left stays and follows the poster, and the reverse. "Names on the maps" goes.
- A map with one resort: its caption is the resort's name. Changing it also changes the map's label and the default
  title, as the removed field did, until those have a text of their own. Every other text changes alone.
- A numeral stands under the mountain and beside the map; both change together.
- Trailing digits in a mountain's text are its height and keep the small grey style.
- A label the visitor wrote is always drawn, even where it covers another, or it could not be clicked again.
- Chinese, Japanese and Korean letters count as one em wide, so such texts are shrunk to fit like others.
- Downloads carry the new texts and nothing of the editing. A poster with no text changed stays byte-identical.

## Approaches

- **An input laid over the text (chosen).** The preview is redrawn whole on every change, so typing inside the SVG would
  lose the cursor; the input lives outside it.
- Editing the SVG text itself: the cursor problem, and no browser support for editable SVG text.
- Moving the fields to the right column: no direct editing, and on phones they would end up under all controls.

## Non-goals

Moving or restyling text, hiding a text, remembering texts across a reload.
