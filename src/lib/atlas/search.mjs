// Resort search over resorts.json: accent- and case-insensitive prefix matching on name words and on every
// locality an area spans, ranked by how well the name matches and by how big the area is.
// Letters NFD leaves whole (no accent to strip), spelled the way people type them: Beitostølen, Großarl, Białka.
const SPELL = { ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', ł: 'l', đ: 'd' };
export const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase()
  .replace(/[øæœßłđ]/g, c => SPELL[c]);

const words = s => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// Kitzbuehel, Moelltal, Laengenfeld: the German way to type an umlaut without one.
const unUmlaut = t => t.replace(/([aou])e/g, '$1');
const hits = (token, ws) => {
  const plain = unUmlaut(token);
  return ws.some(w => w.startsWith(token) || w.startsWith(plain));
};

// How well the name matches, in log2 units of area size: a prefix match needs an area eight times bigger
// to lose to a substring match; a match on the locality alone needs one four times bigger than a substring.
const BONUS = { exact: 7, prefix: 5, word: 2, place: 0 };
const pisteKm = r => Object.values(r.km ?? {}).reduce((a, b) => a + (Number(b) || 0), 0);

export function searchResorts(resorts, query, limit = 12) {
  const tokens = words(query);
  if (!tokens.length) return [];
  const out = [];
  for (const r of resorts) {
    const name = words(r.name);
    const other = [...words(r.locality), ...(r.near ?? []).flatMap(words), ...words(r.country)];
    let all = true, inName = true;
    for (const t of tokens) {
      const n = hits(t, name);
      if (!n) inName = false;
      if (!n && !hits(t, other)) { all = false; break; }
    }
    if (!all) continue;
    const kind = !inName ? 'place'
      : name.join(' ') === tokens.join(' ') ? 'exact'
      : hits(tokens[0], name.slice(0, 1)) ? 'prefix' : 'word';
    // a single lift or a nursery slope has a kilometre or two of piste; a whole ski area has tens or hundreds
    out.push({ r, score: BONUS[kind] + Math.log2(1 + pisteKm(r)) });
  }
  out.sort((a, b) => b.score - a.score || a.r.name.length - b.r.name.length || (a.r.name < b.r.name ? -1 : 1));
  return out.slice(0, limit).map(x => x.r);
}

/** The areas with the most piste km (ties by name), for a search box nobody has typed in yet. */
export const largestResorts = (resorts, limit = 12) => [...resorts]
  .sort((a, b) => pisteKm(b) - pisteKm(a) || (a.name < b.name ? -1 : 1)).slice(0, limit);
