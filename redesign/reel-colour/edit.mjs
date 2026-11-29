// Colour film reel, cut to "D:\Film website\Color\bg.m4a" from 1:25 to 3:48 (option "A+ long", 143 s).
// Clip times below are seconds into the clip. Analysis: beats.mjs → beats.json (beats from the drop to the stop).
//   0–15 s   quiet intro: photos change on the volume peaks, slowly
//   15.0 s   the drop; from here one photo per bar (4 beats, ~2 s, tempo drifts 114–124 BPM as it's played live),
//            every 2 beats in the two loudest stretches. Exactly 50 bars to the hard stop at 115.8 s.
//   115.8 s  the stop: redscale from here, slow, on the sax phrase entries, then the WEN card as it dies away.
// Photos run by colour (same roll/stock together), cool → hot, and within each colour by theme:
// portraits, dogs, city, others. Every photo whole (fit to frame), no zoom, hard cuts.
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
export const W = 1920, H = 1080, FPS = 30, DUR = 143;
export const CLIP = { file: '/mnt/d/Film website/Color/bg.m4a', start: 85, dur: DUR, fadeIn: 1.5, fadeOut: 5 };
const BT = JSON.parse(fs.readFileSync(path.join(ROOT, 'redesign/reel-colour/beats.json'), 'utf8')).beats;
if (BT.length !== 201) throw new Error('beats.json: expected 201 beats from the drop to the stop');

const INTRO = [0, 5.25, 7.56, 11.03];                  // fade in; volume peaks at 1:30.3, 1:32.6, 1:36.0
const DOUBLE = new Set([10, 11, 12, 13, 14, 15, 16, 22, 23, 24, 25, 26, 27]);   // bars cut every 2 beats (loudest)
const groove = [];
for (let bar = 0; bar < 50; bar++) { groove.push(BT[bar * 4]); if (DOUBLE.has(bar)) groove.push(BT[bar * 4 + 2]); }
const STOP = BT[200];                                   // last hit before the breakdown (115.8 s)
const OUTRO = [STOP, 119.37, 122.07, 126.1, 129.74, 132.95];   // sax phrase entries
const CARD = 136.25;

// photo order (contact sheet: redesign/reel-colour/order.jpg)
const C1_INTRO = ['000040', '84200010', '000020660011', '000058'];                             // cool & muted: city, other
const C1 = ['000079620009', '000051', '84200001', '000020650032', '000020650028'];  // the drop: portraits, then the two studio frames
const C2 = ['000064630007', '000064630016', '000064630021', '000064630029', '000077010015',     // lush green
  '000077010016', '000064630020', '000064630024'];
const C3 = ['000030030013', '000030030021', '000030030023', '000030030025', '73970008', '000082900011',  // sunny daylight
  '000039680004', '000079710017', '000020660007', '000020660015', '000085290016', '000085290013', '000085270012',
  '000085270005', '000032010015',
  '000030030001', '000030030011', '000085270018', '000085270020', '000062590019', '000079710027', '000085270031', '000051580024',
  '000028', '000055550001', '000035'];   // tulips, the hydrangea, then the garden piano
const C4 = ['000032010011', '000032010022', '000032010025', '000002010032', '000020660020', '000049730002',  // warm indoor & flash
  '000049730029', '000055560035', '000039670014', '000039670021', '000030040006', '000030040008',
  '000032010004', '000085270021', '000051580027'];
const C5 = ['000002000003', '000002000008', '000002000015', '000002000021'];                   // amber tungsten
const C6 = ['67060009', '67060027', '67060033', '67060022', '67060028'];                       // yellow-magenta
const C7 = ['03550022', '03550004', '03550017', '03550020', '03550009', '03550033'];           // redscale, the slow ending
export const GROUPS = [['cool & muted', C1_INTRO.length + C1.length], ['lush green', C2.length], ['sunny daylight', C3.length],
  ['warm indoor & flash', C4.length], ['amber tungsten', C5.length], ['yellow-magenta', C6.length], ['redscale', C7.length]];

const order = [...C1_INTRO, ...C1, ...C2, ...C3, ...C4, ...C5, ...C6, ...C7, 'TITLE'];
const times = [...INTRO, ...groove, ...OUTRO, CARD].map((t, i) => i ? +(t - .02).toFixed(3) : 0);
const fixed = [...INTRO, ...groove, ...OUTRO, CARD];
if (order.length !== fixed.length) throw new Error(`slots ${fixed.length}, photos ${order.length}`);
if (new Set(order).size !== order.length) throw new Error('a photo repeats');
export const shots = order.map((id, i) => ({ id, start: times[i], end: i + 1 < times.length ? times[i + 1] : DUR }));
export const DROP = times[INTRO.length];

const IM = path.join(ROOT, 'images'), CO = '/mnt/d/Film website/Color';
const imFiles = fs.readdirSync(IM), coFiles = fs.readdirSync(CO);
// photos from outside the Color folder
const EXTRA = { '000055550001': '/mnt/d/Film Gallery/Erika and Tyler Wedding 2026/lusterphoto_00005555_2026-11-05_2310/00005555/000055550001.jpg' };
export const src = id => {
  if (EXTRA[id]) return EXTRA[id];
  if (id === 'TITLE') return path.join(ROOT, 'redesign/reel/title.png');   // "WEN", made by redesign/reel/title.mjs
  const base = f => f.replace(/\.[^.]+$/, '');
  const a = imFiles.find(f => base(f) === id && /\.jpe?g$/i.test(f)); if (a) return path.join(IM, a);
  const b = coFiles.find(f => base(f) === id && /\.jpe?g$/i.test(f)); if (b) return path.join(CO, b);
  throw new Error('no source for ' + id);
};
// light, shared look: black and white points pulled a third of the way to a common range, on all three channels
// equally (so each stock keeps its colour cast). Returns raw RGB, long side up to `size`.
export async function prep(id, size = 2600) {
  const { data, info } = await sharp(src(id)).rotate().removeAlpha().toColourspace('srgb')
    .resize(size, size, { fit: 'inside', withoutEnlargement: id === 'TITLE' }).raw().toBuffer({ resolveWithObject: true });
  if (id !== 'TITLE') {
    const h = new Uint32Array(256); for (let i = 0; i < data.length; i += 3) h[Math.round(.3 * data[i] + .59 * data[i + 1] + .11 * data[i + 2])]++;
    const total = data.length / 3, at = q => { let c = 0; for (let v = 0; v < 256; v++) { c += h[v]; if (c >= q * total) return v; } return 255; };
    const lo = at(.005), hi = Math.max(at(.995), lo + 1);
    const tlo = lo + (8 - lo) / 3, thi = hi + (245 - hi) / 3, k = (thi - tlo) / (hi - lo);
    const lut = Uint8Array.from({ length: 256 }, (_, v) => Math.max(0, Math.min(255, Math.round(tlo + (v - lo) * k))));
    for (let i = 0; i < data.length; i++) data[i] = lut[data[i]];
  }
  return { data, w: info.width, h: info.height };
}
