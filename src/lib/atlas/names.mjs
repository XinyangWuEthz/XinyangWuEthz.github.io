// Pick a readable Latin-script name from an OpenSkiMap name such as
// '白馬八方尾根, Hakuba Happo One'. Returns null when no part is Latin.
const LATIN = /^[\p{Script=Latin}\p{N}\p{P}\p{S}\p{Z}]+$/u;

export function latinName(name) {
  if (typeof name !== 'string') return null;
  for (const part of name.split(',')) {
    const p = part.trim();
    if (p && /\p{L}/u.test(p) && LATIN.test(p)) return p;
  }
  return null;
}
