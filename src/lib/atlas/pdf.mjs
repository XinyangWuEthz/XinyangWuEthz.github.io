// A one-page PDF around a JPEG: the page is the sheet in points and the image fills it. Pure; the poster's PDF
// download rasterises the composed SVG to a JPEG and wraps it here, so print shops get the fonts baked in.

const pt = mm => String(Math.round(mm * 72 / 25.4 * 100) / 100);

/** jpeg: Uint8Array (baseline or progressive, RGB); width/height: its pixels; mm: the sheet. → Uint8Array. */
export function pdfFromJpeg(jpeg, { width, height, mm }) {
  const W = pt(mm.w), H = pt(mm.h);
  const enc = new TextEncoder();
  const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
    [`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream'],
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  const parts = [], offsets = [];
  let length = 0;
  const push = p => { const b = typeof p === 'string' ? enc.encode(p) : p; parts.push(b); length += b.length; };
  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));   // "%âãÏÓ\n": marks the file as binary
  objects.forEach((body, i) => {
    offsets.push(length);
    push(`${i + 1} 0 obj\n`);
    for (const p of [].concat(body)) push(p);
    push('\nendobj\n');
  });
  const xref = length;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
    + offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
    + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const b of parts) { out.set(b, at); at += b.length; }
  return out;
}
