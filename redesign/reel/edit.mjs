// The reel's edit: which photo, when. Shared by reel.mjs (renders the MP4) and premiere.mjs (exports a Premiere Pro project).
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
export const B = JSON.parse(fs.readFileSync(path.join(ROOT, 'redesign/reel/beats.json'), 'utf8'));
export const W = 1920, H = 1080, FPS = 30, P = B.period, beat = n => n * P + B.beats[0];
export const DUR = B.duration;

// v8: one cut each time the music's repeating pattern starts again (cuts.mjs, from pattern.json made by pattern.mjs).
// SECTIONS: where the pattern repeats and the range its repeat length falls in. Between sections, where nothing
// repeats, the photo changes only on the big volume peaks (peaks.json, at least FREE dB). Distinct photos only.
// The ending is slow on purpose: black, the big hit, one more photo, the deer double frame, then the @wenlanbo card.
import { track } from './cuts.mjs';
export const SECTIONS = [
  { name: 'pattern 1.07 s, every second repeat', from: 2.3, to: 30.8, lo: .9, hi: 1.25, every: 2 },   // slow first half
  { name: 'bridge 1.2–1.4 s', from: 31.3, to: 36.0, lo: 1.1, hi: 1.5 },
  { name: 'fast 0.79–0.86 s', from: 39.35, to: 61.6, lo: .7, hi: .92 }    // starts on the entrance at 39.41 s
];
export const FREE = 10, GAP = .45, BLACK = [62.3, null];   // black from 62.3 s (music nearly stops) to the big hit
const PK = JSON.parse(fs.readFileSync(path.join(ROOT, 'redesign/reel/peaks.json'), 'utf8')).peaks;
const K = n => `kodak_400_bw_30933_91046_201634_0002525900${n}`;
const P2 = id => `0000403600${id}`;
// v8 order, chosen by eye (contact sheet: redesign/reel/order-v8.jpg). One photo per slot, no repeats, no look-alikes.
// Slow part (2.2 s each, tall photos only here): city → street → single portraits → river; bridge: pairs; near-silence: dark.
const SLOW = [
  P2(30), 'L1001535',                                                    // intro: the arch (fade in), the church on the 1.6 s hit
  '000005600029', 'L1001548', '000067540011', '000005600024', '000005600008', K('02'),           // clock tower, street
  'L1001617', 'L1001402', 'L1000271', 'L1000754',                        // single portraits, quiet
  '000005600012', '000005600021', 'L1001607',                            // the river: bridge, lawn, waterfront
  'L1000198', '000001390030', '000063150021', '724-56',                  // bridge: pairs, then four
  'L1001077', 'L1000111'                                                 // near-silence: dog in arms, night skyline into the drop
];
// Fast part (one per repeat, landscape only): crowds, the shop event (its four best), faces, cars, dogs, evening
const FAST = [
  '000001390012', K('12'), 'L1000186', P2(19), 'L1000032', 'Feb 17-4', P2(10), 'IMG_0787', '000022140019', 'L1000949',
  'L1000036', 'L1001287', P2(31), 'L1000285', P2(23), 'L1001563', 'DSC00456', 'L1000151', 'L1000251', P2(26),
  'L1000246', '211-4', 'L1001044', '724-70', 'L1001069', 'L1000048', 'L1001731'
];
const LAST_BEFORE_BLACK = '000067700019';                               // the car panorama, as the music drops out

// cut times
const marks = [];
for (const sec of SECTIONS) {
  // a section that opens on a big hit cuts there first, even when the hit sits off the repeat grid
  const open = PK.filter(p => p.prom >= FREE && p.t >= sec.from && p.t < sec.from + .6).sort((a, b) => b.prom - a.prom)[0];
  if (open) marks.push({ t: open.t, why: `${sec.name}: entrance` });
  track(sec.from, sec.to, sec.lo, sec.hi).filter((t, i) => i % (sec.every || 1) === 0)
    .forEach(t => { if (!open || t - open.t >= GAP) marks.push({ t, why: sec.name }); });
}
const inSection = t => SECTIONS.some(sec => t >= sec.from - .1 && t <= sec.to + .1);
for (const p of PK) if (p.prom >= FREE && p.t > 1 && p.t < DUR - 3 && !inSection(p.t) && p.t < BLACK[0] - .5) marks.push({ t: p.t, why: `volume peak ${p.prom.toFixed(0)} dB` });
marks.sort((a, b) => a.t - b.t);
const kept = []; for (const m of marks) if (!kept.length || m.t - kept.at(-1).t >= GAP) kept.push(m);
const cuts = kept.map(m => +(m.t - .02).toFixed(3));   // a frame early reads as on time
const before = cuts.length + 1;

// the ending, slow: the big hit after the black (with a white flash), the second hit, then the deer double frame
// from where the sax pattern comes back (70.3 s), and the @wenlanbo card from its last repeat to the end
const hitPk = PK.filter(p => p.t > 62.95 && p.t < 63.6).sort((a, b) => b.prom - a.prom)[0];
const hit2 = PK.filter(p => p.t > 66.5 && p.t < 68.5).sort((a, b) => b.prom - a.prom)[0];
const outro = track(70.2, 74.9, 1, 1.3);
const ENDING = [
  { t: hitPk.t, id: '000055950005', why: 'the big hit' },
  { t: hit2.t, id: '000063140038', why: 'second hit' },
  { t: outro[0], id: '000001400038', why: 'sax pattern returns: last photo' },
  { t: outro.at(-1), id: 'TITLE', why: 'end card' }
].map(e => ({ ...e, t: +(e.t - .02).toFixed(3) }));
BLACK[1] = ENDING[0].t;

const nSlow = 1 + cuts.filter(t => t < 39.3).length, nFast = cuts.filter(t => t >= 39.3).length - 1;
if (nSlow !== SLOW.length || nFast !== FAST.length) throw new Error(`slots: slow ${nSlow} (have ${SLOW.length}), fast ${nFast} (have ${FAST.length})`);
const mix = [...SLOW, ...FAST];
const order = [...mix, LAST_BEFORE_BLACK, null, ...ENDING.map(e => e.id)];
const times = [0, ...cuts, BLACK[0], ...ENDING.map(e => e.t), DUR];
export const shots = order.map((id, i) => ({ id, start: times[i], end: times[i + 1] }));
if (new Set(order.filter(Boolean)).size !== order.filter(Boolean).length) throw new Error('a photo repeats');
export const HIT = ENDING[0].t;
export const MARKS = [...kept.map(m => ({ t: +(m.t - .02).toFixed(3), why: m.why })), { t: BLACK[0], why: 'black' }, ...ENDING];

// originals (largest available), decoded once to greyscale ~2600px wide
const files = fs.readdirSync(path.join(ROOT, 'images'));
export const src = id => {
  if (id === 'TITLE') return path.join(ROOT, 'redesign/reel/title.png');   // made by title.mjs
  const f = files.find(f => f.replace(/\.[^.]+$/, '') === id); return f ? path.join(ROOT, 'images', f) : path.join(ROOT, 'photos/l', id + '.jpg'); };

// One look for every photo: greyscale, then black and white points pulled halfway towards a common range (darkest
// 0.5% → 6, brightest 0.5% → 246), so film scans and digital frames sit together without flattening a high-key
// or low-key photo. Returns raw greyscale pixels, long side up to `size`.
export async function prep(id, size = 2600) {
  const { data, info } = await sharp(src(id)).rotate().greyscale().resize(size, size, { fit: 'inside', withoutEnlargement: id === 'TITLE' })
    .raw().toBuffer({ resolveWithObject: true });
  if (id !== 'TITLE') {
    const h = new Uint32Array(256); for (let i = 0; i < data.length; i += info.channels) h[data[i]]++;
    const total = data.length / info.channels, at = q => { let c = 0; for (let v = 0; v < 256; v++) { c += h[v]; if (c >= q * total) return v; } return 255; };
    const lo = at(.005), hi = Math.max(at(.995), lo + 1);
    const tlo = (lo + 6) / 2, thi = (hi + 246) / 2, k = (thi - tlo) / (hi - lo);
    const lut = Uint8Array.from({ length: 256 }, (_, v) => Math.max(0, Math.min(255, Math.round(tlo + (v - lo) * k))));
    for (let i = 0; i < data.length; i++) data[i] = lut[data[i]];
  }
  return { data, w: info.width, h: info.height, c: info.channels };
}
