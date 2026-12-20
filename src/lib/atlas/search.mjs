// Resort search over resorts.json: accent- and case-insensitive prefix matching on name words.
export const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();

const words = s => fold(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const hits = (token, ws) => ws.some(w => w.startsWith(token));

export function searchResorts(resorts, query, limit = 12) {
  const tokens = words(query);
  if (!tokens.length) return [];
  const out = [];
  for (const r of resorts) {
    const name = words(r.name);
    const other = [...words(r.locality), ...words(r.country)];
    let all = true, inName = true;
    for (const t of tokens) {
      const n = hits(t, name);
      if (!n) inName = false;
      if (!n && !hits(t, other)) { all = false; break; }
    }
    // name matches first; among them, a name that starts with the query beats one that merely contains it
    if (all) out.push({ r, tier: inName ? (name[0]?.startsWith(tokens[0]) ? 0 : 1) : 2 });
  }
  out.sort((a, b) => a.tier - b.tier || a.r.name.length - b.r.name.length);
  return out.slice(0, limit).map(x => x.r);
}
