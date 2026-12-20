// The poster's embedded fonts as base64, read from public/fonts (the browser page fetches the same files).
import fs from 'node:fs';

const FONTS = new URL('../../public/fonts/', import.meta.url);
const read = name => fs.readFileSync(new URL(name, FONTS)).toString('base64');

/** { plex, plexExt, fondamento } for composePoster / composeMaps. */
export function posterFonts() {
  return {
    plex: read('ibm-plex-sans-latin-wght-normal.woff2'),
    plexExt: read('ibm-plex-sans-latin-ext-wght-normal.woff2'),
    fondamento: read('fondamento-latin-400-normal.woff2'),
  };
}
