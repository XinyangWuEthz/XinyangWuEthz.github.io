import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { pdfFromJpeg } from '../../../src/lib/atlas/pdf.mjs';

const latin1 = bytes => Buffer.from(bytes).toString('latin1');
const fake = new Uint8Array([0xff, 0xd8, 0x00, 0x80, 0xff, 0xd9]);

test('starts with a PDF 1.4 header and a binary comment', () => {
  const s = latin1(pdfFromJpeg(fake, { width: 1, height: 1, mm: { w: 210, h: 297 } }));
  assert.ok(s.startsWith('%PDF-1.4\n%'));
});

test('every xref offset points at its object, and startxref at the table', () => {
  const s = latin1(pdfFromJpeg(fake, { width: 1, height: 1, mm: { w: 210, h: 297 } }));
  const xref = s.lastIndexOf('\nxref\n') + 1;
  const start = Number(s.match(/startxref\n(\d+)\n%%EOF\s*$/)[1]);
  assert.equal(start, xref);
  const [, first, count] = s.slice(xref).match(/^xref\n(\d+) (\d+)\n/);
  assert.equal(Number(first), 0);
  const rows = s.slice(xref).split('\n').slice(2, 2 + Number(count));
  assert.match(rows[0], /^0000000000 65535 f ?$/);
  rows.slice(1).forEach((row, i) => {
    const offset = Number(row.slice(0, 10));
    assert.ok(s.startsWith(`${i + 1} 0 obj`, offset), `object ${i + 1} at ${offset}: ${JSON.stringify(s.slice(offset, offset + 12))}`);
  });
  assert.match(s, new RegExp(`trailer\\n<< /Size ${count} /Root 1 0 R >>`));
});

test('the MediaBox is the sheet in points', () => {
  const box = mm => latin1(pdfFromJpeg(fake, { width: 1, height: 1, mm })).match(/\/MediaBox \[([^\]]+)\]/)[1];
  assert.equal(box({ w: 210, h: 297 }), '0 0 595.28 841.89');
  assert.equal(box({ w: 841, h: 594 }), '0 0 2383.94 1683.78');
  assert.equal(box({ w: 609.6, h: 914.4 }), '0 0 1728 2592');
});

test('the image stream is the JPEG, byte for byte', () => {
  const jpeg = new Uint8Array(300).map((_, i) => (i * 7) & 255);
  const out = pdfFromJpeg(jpeg, { width: 20, height: 15, mm: { w: 210, h: 297 } });
  const s = latin1(out);
  assert.match(s, /\/Width 20 \/Height 15 \/ColorSpace \/DeviceRGB \/BitsPerComponent 8 \/Filter \/DCTDecode \/Length 300/);
  const at = s.indexOf('stream\n', s.indexOf('/DCTDecode')) + 'stream\n'.length;
  assert.deepEqual(out.slice(at, at + 300), jpeg);
});

const hasPdfinfo = (() => { try { execFileSync('pdfinfo', ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } })();

test('pdfinfo reads a real JPEG wrapped as A4', { skip: !hasPdfinfo && 'pdfinfo not on PATH' }, async () => {
  const jpeg = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#4a6' } }).jpeg().toBuffer();
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ski-pdf-')), 'a4.pdf');
  fs.writeFileSync(file, pdfFromJpeg(new Uint8Array(jpeg), { width: 40, height: 30, mm: { w: 210, h: 297 } }));
  const info = execFileSync('pdfinfo', [file], { encoding: 'utf8' });
  assert.match(info, /^Pages:\s+1$/m);
  assert.match(info, /^Page size:\s+595\.28 x 841\.89 pts/m);
});
