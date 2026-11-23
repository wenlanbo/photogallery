// Black & white film reel, cut to bg.m4a (110.3 BPM). Pure photographs, still frames, hard cuts on the beat.
// Usage: node redesign/reel/reel.mjs <ffmpeg> <audio> <out.mp4>          full render
//        node redesign/reel/reel.mjs <ffmpeg> <audio> <dir> --stills 1,22,40,63.1   frames as JPG
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const [, , FF, AUDIO, OUT] = process.argv;
const stillsArg = process.argv.includes('--stills') ? process.argv[process.argv.indexOf('--stills') + 1] : null;
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const B = JSON.parse(fs.readFileSync(path.join(ROOT, 'redesign/reel/beats.json'), 'utf8'));
const W = 1920, H = 1080, FPS = 30, P = B.period, beat = n => n * P + B.beats[0];
const DUR = B.duration;

// [photo id, length in beats]; null id = black. Times come from the beat grid, a few cuts snap to hits.
const K = n => `kodak_400_bw_30933_91046_201634_0002525900${n}`;
// Distinct photos only, no repeats; look-alikes left out (same car twice, same sitter twice, same spot twice).
// Slow film frames first (8 → 6 → 4 beats); from 39 s, where the melody runs fast, a cut on every beat,
// alternating the rest of the film frames with black & white digital frames. Slower again after the hit.
const P2 = id => `0000403600${id}`;
const FILM_FAST = [P2('07'), '000005600024', P2(16), '000067540020', P2('01'), '000022140019', P2(10),
  P2(29), P2(23), P2(17), P2(31), P2(24), '000063150021', P2('05')];
const DIGITAL = ['L1000111', '211-4', 'L1000198', 'DSC00574', 'L1001617', 'L1000032', 'L1001535', '724-56', 'L1000036',
  'L1001402', 'Feb 17-4', 'L1001451', 'L1000754', 'DSC00456', 'L1000949', 'L1000266', 'L1001607', 'L1000186',
  'L1001287', 'L1000285', 'L1000048', '724-70', 'L1001731', 'L1001069', 'L1000151'];
const FAST = []; for (let i = 0; i < DIGITAL.length || i < FILM_FAST.length; i++) { if (DIGITAL[i]) FAST.push(DIGITAL[i]); if (FILM_FAST[i]) FAST.push(FILM_FAST[i]); }
const EDIT = [
  ['000040360030', 3],                                                   // arch, fade in, cut on the 1.6 s hit
  ...[K('02'), '000005600008', '000005600012', '000067700018'].map(id => [id, 8]),
  ...['000005600029', '000001390030', '000067540011'].map(id => [id, 6]),
  ...['000001390012', P2(19), '000005600021', K('12')].map(id => [id, 4]), [P2(26), 3],   // → 39.2 s
  ...FAST.map(id => [id, 1]),                                            // 39.2 → 60.4 s, one beat each
  ['000067700019', 'until:62.0'],                                        // into the near-silence
  [null, 'until:63.007'],                                                // black, then the hit
  ['000055950005', 2], ['000063140038', 2],
  ['000067540003', 8],
  ['000001400038', 'until:end']                                          // deer double frame, fade out
];
const shots = []; let t = 0, b = 0;
for (const [id, len] of EDIT) {
  let end;
  if (typeof len === 'number') { b += len; end = beat(b); }
  else if (len === 'until:end') end = DUR;
  else { end = +len.split(':')[1]; b = Math.round((end - B.beats[0]) / P); }
  shots.push({ id, start: t, end }); t = end;
}

// originals (largest available), decoded once to greyscale ~2600px wide
const files = fs.readdirSync(path.join(ROOT, 'images'));
const src = id => { const f = files.find(f => f.replace(/\.[^.]+$/, '') === id); return f ? path.join(ROOT, 'images', f) : path.join(ROOT, 'photos/l', id + '.jpg'); };
const cache = new Map();
async function load(id) {
  if (cache.has(id)) return cache.get(id);
  const { data, info } = await sharp(src(id)).rotate().greyscale().resize(2600, 2600, { fit: 'inside', withoutEnlargement: false })
    .linear(1.06, -6).raw().toBuffer({ resolveWithObject: true });
  const v = { data, w: info.width, h: info.height, c: info.channels }; cache.set(id, v);
  if (cache.size > 6) cache.delete(cache.keys().next().value);
  return v;
}
const ease = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

async function frame(time) {
  const i = shots.findIndex(s => time < s.end); const s = shots[i < 0 ? shots.length - 1 : i];
  let level = 1;
  if (time < 1.2) level = time / 1.2;                                  // fade in
  if (time > DUR - 3.5) level = Math.max(0, (DUR - time) / 3.5);         // fade out
  if (!s.id || level <= 0) return Buffer.alloc(W * H, 0);
  const img = await load(s.id);
  const pano = img.w / img.h > 2.1, tall = img.w / img.h < 1.2;
  const z = 1, dx = 0;                                                   // still frames, hard cuts only
  const base = pano ? W / img.w : tall ? H / img.h : Math.max(W / img.w, H / img.h);   // panoramas letterbox, portraits pillarbox, others fill
  const sc = base * z, rw = Math.round(img.w * sc), rh = Math.round(img.h * sc);
  let im = sharp(img.data, { raw: { width: img.w, height: img.h, channels: img.c } }).resize(rw, rh);
  let buf;
  if (rw >= W && rh >= H) {
    const left = Math.round(Math.min(rw - W, Math.max(0, (rw - W) / 2 + dx))), top = Math.round((rh - H) / 2);
    buf = await im.extract({ left, top, width: W, height: H }).extractChannel(0).raw().toBuffer();
  } else {
    const cw = Math.min(rw, W), ch = Math.min(rh, H);
    const part = await im.extract({ left: Math.round((rw - cw) / 2), top: Math.round((rh - ch) / 2), width: cw, height: ch }).extractChannel(0).raw().toBuffer();
    buf = Buffer.alloc(W * H, 0); const ox = Math.round((W - cw) / 2), oy = Math.round((H - ch) / 2);
    for (let y = 0; y < ch; y++) part.copy(buf, (oy + y) * W + ox, y * cw, (y + 1) * cw);
  }
  // a short exposure bloom on the big hit
  const flash = s.id === '000055950005' ? Math.max(0, 1 - (time - s.start) / .12) : 0;
  if (level < 1 || flash > 0) for (let j = 0; j < buf.length; j++) buf[j] = Math.min(255, buf[j] * level + flash * 200);
  return buf;
}

if (stillsArg) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const ts of stillsArg.split(',').map(Number)) await sharp(await frame(ts), { raw: { width: W, height: H, channels: 1 } }).jpeg({ quality: 85 }).toFile(path.join(OUT, `t${ts.toFixed(2)}.jpg`));
  console.log(shots.length, 'shots; last ends', shots.at(-1).end.toFixed(2));
  for (const s of shots) console.log(s.start.toFixed(2).padStart(6), (s.end - s.start).toFixed(2).padStart(5), s.id || '(black)');
} else {
  const ff = spawn(FF, ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-',
    '-i', AUDIO, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '256k', '-t', String(DUR), '-movflags', '+faststart', OUT], { stdio: ['pipe', 'inherit', 'inherit'] });
  const N = Math.ceil(DUR * FPS);
  for (let f = 0; f < N; f++) {
    const ok = ff.stdin.write(await frame(f / FPS));
    if (!ok) await new Promise(r => ff.stdin.once('drain', r));
    if (f % 300 === 0) console.log(`frame ${f}/${N}`);
  }
  ff.stdin.end(); await new Promise(r => ff.on('close', r)); console.log('wrote', OUT);
}
