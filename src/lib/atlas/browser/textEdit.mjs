// Changing the poster's texts on the preview: a click (or Enter on a focused text) lays an input over it, in its font,
// size and place. The input lives outside the SVG, which is replaced whole at every redraw, so the cursor survives one.
//
// Enter or leaving the input keeps the text, Escape brings the previous one back. compose.mjs marks each text with
// data-text (its key; a numeral's stands on the page twice) and data-value (its full wording, before it is cut to fit).

const LIMITS = { title: 120, byline: 48, stats: 120, name: 80, sub: 80, day: 80, numeral: 8 };
/** The most letters a text may have; never fewer than it has already. */
export const maxLetters = (key, value) => Math.max(LIMITS[key.split(':')[0]] ?? 40, value.length);

/** The index of the box nearest to (x, y) and at most `slack` away, or -1; of boxes that share the point, the smallest. */
export function nearestBox(boxes, x, y, slack) {
  let best = -1, near = Infinity, area = Infinity;
  boxes.forEach((b, i) => {
    const d = Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));
    const a = (b.right - b.left) * (b.bottom - b.top);
    if (d <= slack && (d < near || (d === near && a < area))) { best = i; near = d; area = a; }
  });
  return best;
}

/** Where the input's left edge goes, for a text anchored at its start, middle or end; kept inside the sheet. */
export function inputLeft({ left, right }, width, anchor, sheetWidth) {
  const x = anchor === 'end' ? right - width : anchor === 'middle' ? (left + right - width) / 2 : left;
  return Math.max(0, Math.min(x, sheetWidth - width));
}

/**
 * preview: the element the SVG is drawn in; sheet: its positioned box, where the input goes.
 * read(key) → the visitor's wording so far ('' for none); write(key, text) at every letter, and with what read gave
 * when nothing changed in the end; done() once an edit is over, to redraw.
 * Returns { draw(svg) }, which puts a new SVG in the preview and keeps the focus and the open input.
 */
export function textEditor({ preview, sheet, read, write, done }) {
  const doc = preview.ownerDocument, coarse = () => matchMedia('(pointer: coarse)').matches;
  const PAD = 4;
  let open = null;    // { input, id, finish }
  let focusNext = null;   // the text that gets the focus back at the next draw
  const all = () => [...preview.querySelectorAll('[data-text]')];
  const idOf = el => ({ key: el.dataset.text, n: all().filter(e => e.dataset.text === el.dataset.text).indexOf(el) });
  const find = id => {
    if (!id) return;
    const matches = all().filter(e => e.dataset.text === id.key);
    // A wrapped title or a row of figures can become a single line after editing.
    return matches[id.n] ?? matches[0];
  };

  // The text under the input is out of sight, and so is its paper outline (the same text just before it).
  function hide(el) {
    if (!el) return;
    el.style.visibility = 'hidden';
    if (el.previousElementSibling?.matches('text[stroke]')) el.previousElementSibling.style.visibility = 'hidden';
  }

  function draw(svg) {
    const active = doc.activeElement, id = focusNext ?? (preview.contains(active) && active.dataset.text ? idOf(active) : null);
    focusNext = null;
    preview.innerHTML = svg;
    for (const el of preview.querySelectorAll('text[stroke]')) el.setAttribute('aria-hidden', 'true');
    for (const el of all()) {
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', `Change the text: ${el.dataset.value}`);
    }
    if (open) hide(find(open.id));
    else find(id)?.focus({ preventScroll: true });
  }

  function edit(el) {
    open?.finish(true);
    const { text: key, value } = el.dataset, before = read(key), id = idOf(el);
    const css = getComputedStyle(el), svg = preview.querySelector('svg');
    const k = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width, unit = parseFloat(css.fontSize);
    // small print is edited at a readable size; below 16 px a phone would zoom the page in
    const size = Math.max(unit * k, coarse() ? 16 : 14);
    const box = el.getBoundingClientRect(), page = sheet.getBoundingClientRect();
    const input = doc.createElement('input');
    input.type = 'text';
    input.className = 'text-edit';
    input.value = value;
    input.maxLength = maxLetters(key, value);
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', 'Text on the poster');
    Object.assign(input.style, {
      fontFamily: css.fontFamily, fontWeight: css.fontWeight, fontSize: `${size}px`, color: css.fill,
      letterSpacing: `${(parseFloat(css.letterSpacing) || 0) / unit}em`, padding: `0 ${PAD}px`, height: `${size * 1.35}px`,
      top: `${((box.top + box.bottom) / 2 - page.top - size * 0.675) / page.height * 100}%`,
    });
    const place = () => {
      input.style.width = '0';
      const width = Math.min(Math.max(input.scrollWidth + size * 0.5, size * 3), page.width);
      input.style.width = `${width}px`;
      const at = { left: box.left - page.left - PAD, right: box.right - page.left + PAD };
      input.style.left = `${inputLeft(at, width, css.textAnchor, page.width) / page.width * 100}%`;
    };
    let over = false;
    const finish = (keep, refocus = false) => {
      if (over) return;
      over = true;
      open = null;
      if (!keep || input.value === value) write(key, before);
      if (refocus) focusNext = id;
      input.remove();
      done();
    };
    input.addEventListener('input', () => { write(key, input.value); place(); });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('keydown', e => {
      if (e.isComposing || e.keyCode === 229) return;   // Enter and Escape belong to the input method while it composes
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      finish(e.key === 'Enter', true);
    });
    open = { input, id, finish };
    hide(el);
    sheet.append(input);
    place();
    input.focus({ preventScroll: true });
    input.select();
  }

  preview.addEventListener('click', e => {
    const els = all(), i = nearestBox(els.map(el => el.getBoundingClientRect()), e.clientX, e.clientY, coarse() ? 14 : 5);
    if (i >= 0) edit(els[i]);
  });
  preview.addEventListener('keydown', e => {
    if ((e.key !== 'Enter' && e.key !== ' ') || !e.target.dataset?.text) return;
    e.preventDefault();
    edit(e.target);
  });
  return { draw };
}
