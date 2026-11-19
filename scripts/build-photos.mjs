// Build web-sized copies + a metadata manifest from the originals in images/.
// Usage: npm run photos            (needs the dev dependencies: sharp, exifr)
//        npm run photos -- --force (re-encode every web copy)
// Output: photos/l/<name>.jpg (1600px), photos/s/<name>.jpg (480px), photos/photos.json
//
// photos/groups.json says which chapter each original belongs to. Anything not listed is "people".
// A value can be a chapter name, or an object to override what the metadata can't tell:
//   "IMG_0189.JPG": { "chapter": "people", "source": "Instax print" }
//   "000123.jpg":   { "chapter": "city", "film": "Kodak Portra 400" }
//   "DSC0042.jpg":  { "film": false }        // not film, even if a scanner made it
//
// Originals: set ORIGINALS_URL (in .env) to where the full-size files are served, e.g. https://photos.enlan.bo/
// (upload them with npm run originals). Each photo then gets an "original" link the site can open.
import 'dotenv/config';
import sharp from 'sharp';
import exifr from 'exifr';
import fs from 'fs';
import path from 'path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SRC = path.join(root, 'images');
const OUT = path.join(root, 'photos');
const CHAPTERS = ['people', 'dogs', 'city', 'night', 'still'];
const groups = JSON.parse(fs.readFileSync(path.join(OUT, 'groups.json'), 'utf8'));
fs.mkdirSync(path.join(OUT, 'l'), { recursive: true });
fs.mkdirSync(path.join(OUT, 's'), { recursive: true });

const CAMERA = {
  'LEICA M11-P': 'Leica M11-P', 'ILCE-7M4': 'Sony A7 IV', 'X-T30': 'Fuji X-T30',
  'GR III': 'Ricoh GR III', 'iPhone 15 Pro': 'iPhone 15 Pro'
};
// Film scans carry the lab scanner in their metadata instead of a camera
const SCANNER = /noritsu|frontier|fuji photo film|pakon|coolscan|flextight|imacon|plustek|epson|canoscan|nikon scan/i;

const files = fs.readdirSync(SRC).filter(f => /\.jpe?g$/i.test(f)).sort();
const force = process.argv.includes('--force');
const out = [], unlisted = [], unknown = [], warn = [];
const ORIG = process.env.ORIGINALS_URL ? process.env.ORIGINALS_URL.replace(/\/?$/, '/') : null;
// only link originals that are actually uploaded (record kept by npm run originals); no record = trust ORIGINALS_URL
const UPLOG = path.join(root, 'scripts', 'originals-uploaded.json');
const uploaded = ORIG && fs.existsSync(UPLOG) ? JSON.parse(fs.readFileSync(UPLOG, 'utf8')) : null;
const fresh =(dst, src) => !force && fs.existsSync(dst) && fs.statSync(dst).mtimeMs >= fs.statSync(src).mtimeMs;

for (const f of files) {
  const name = f.replace(/\.[^.]+$/, '');
  const src = path.join(SRC, f);
  const L = path.join(OUT, 'l', name + '.jpg'), S = path.join(OUT, 's', name + '.jpg');
  try {
    if (!fresh(L, src)) await sharp(src).rotate().resize(1600, 1600, { fit: 'inside' }).jpeg({ quality: 78, mozjpeg: true }).toFile(L);
    if (!fresh(S, src)) await sharp(src).rotate().resize(480, 480, { fit: 'inside' }).jpeg({ quality: 74, mozjpeg: true }).toFile(S);
  } catch (e) { warn.push(`${f}: could not read (${e.message})`); continue; }
  const { width: w, height: h } = await sharp(L).metadata();

  // black & white or colour: mean channel spread on a tiny copy
  const { data, info } = await sharp(S).resize(48, 48, { fit: 'inside' }).raw().toBuffer({ resolveWithObject: true });
  let spread = 0;
  for (let k = 0; k < data.length; k += info.channels) spread += Math.max(data[k], data[k + 1], data[k + 2]) - Math.min(data[k], data[k + 1], data[k + 2]);
  const tone = spread / (data.length / info.channels) < 14 ? 'bw' : 'color';

  const g = groups[f];
  const o = typeof g === 'object' && g ? g : { chapter: g };
  if (g === undefined) unlisted.push(f);
  const chapter = o.chapter || 'people';
  if (!CHAPTERS.includes(chapter)) warn.push(`${f}: unknown chapter "${chapter}" (use ${CHAPTERS.join(', ')})`);

  let x = {};
  try { x = (await exifr.parse(src, ['Make', 'Model', 'LensModel', 'DateTimeOriginal'])) || {}; } catch {}
  const scanned = SCANNER.test(`${x.Make || ''} ${x.Model || ''}`);
  let source = null, roll = null, frame = null;
  if (o.film === false) { /* explicitly not film */ }
  else if (/^84(19|20)\d{4}$/.test(name)) { source = '35mm colour negative'; roll = name.slice(0, 4); frame = String(parseInt(name.slice(4), 10)); }
  else if (/^kodak_400_bw/i.test(name)) { source = 'Kodak 400 B&W film'; roll = 'KODAK 400'; frame = String(parseInt(name.slice(-4), 10)); }
  else if (o.film || scanned) { source = typeof o.film === 'string' ? o.film : tone === 'bw' ? 'Black & white film' : 'Colour film'; roll = 'scan'; }
  if (!roll) {
    const model = (x.Model || '').replace(/^RICOH /, '').trim();
    source = CAMERA[model] || [x.Make, x.Model].filter(Boolean).join(' ') || null;
  }
  if (o.source) source = o.source;
  if (!source) unknown.push(f);

  let lens = x.LensModel && !/----/.test(x.LensModel) && !roll ? x.LensModel : null;
  if (lens) lens = lens.replace('Summilux-M 1:1.4/35', 'Summilux 35mm f/1.4').replace('R-Adapter M', 'vintage R lens').replace(/^(\d+)\.0 mm$/, '$1mm');
  if (lens && /iPhone/.test(lens)) lens = /Instax/.test(source || '') ? null : lens.replace(/^iPhone [\w ]+? (back|front)/, '$1');
  const date = x.DateTimeOriginal instanceof Date ? x.DateTimeOriginal.toISOString().slice(0, 10) : null;

  const p = { id: name, w, h, tone, group: chapter, source, lens, date, roll, frame };
  if (ORIG && (!uploaded || uploaded[f] === fs.statSync(src).size)) {
    const m = await sharp(src).metadata(), turn = (m.orientation || 1) >= 5;
    Object.assign(p, { original: ORIG + encodeURIComponent(f), ow: turn ? m.height : m.width, oh: turn ? m.width : m.height, mb: +(fs.statSync(src).size / 1048576).toFixed(1) });
  }
  out.push(p);
  process.stdout.write('.');
}

// remove web copies whose original is gone
const keep = new Set(out.map(p => p.id + '.jpg'));
let removed = 0;
for (const d of ['l', 's']) for (const f of fs.readdirSync(path.join(OUT, d))) if (!keep.has(f)) { fs.unlinkSync(path.join(OUT, d, f)); removed++; }

// order: film first (by roll/frame), then digital by date
out.sort((a, b) => (!!b.roll - !!a.roll) || (a.roll || '').localeCompare(b.roll || '') || ((+a.frame || 0) - (+b.frame || 0)) || (a.date || '').localeCompare(b.date || '') || a.id.localeCompare(b.id));
fs.writeFileSync(path.join(OUT, 'photos.json'), JSON.stringify(out).replace(/\},\{/g, '},\n{') + '\n');

const count = c => out.filter(p => p.group === c).length;
console.log(`\n${out.length} photos · ${out.filter(p => p.roll).length} film · ${out.filter(p => p.tone === 'bw').length} black & white → photos/photos.json`);
console.log('Chapters: ' + CHAPTERS.map(c => `${c} ${count(c)}`).join(', ') + (removed ? ` · removed ${removed} old web copies` : ''));
if (unlisted.length) console.log(`\nNot in photos/groups.json, so filed under people (${unlisted.length}):\n  ` + unlisted.join('\n  '));
if (unknown.length) console.log(`\nNo camera or scanner in the metadata (${unknown.length}); add "source" or "film" in groups.json:\n  ` + unknown.join('\n  '));
if (ORIG) { const n = out.filter(p => p.original).length; if (n < out.length) console.log(`\nOriginals linked for ${n} of ${out.length}; the rest aren't uploaded yet (npm run originals).`); }
if (!ORIG) console.log('\nORIGINALS_URL is not set, so the site has no "Original" button. See README → Originals.');
if (warn.length) console.log('\nWarnings:\n  ' + warn.join('\n  '));
