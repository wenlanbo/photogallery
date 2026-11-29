// Renders the colour reel (edit.mjs) to MP4, with the clip of the music cut and faded from the full track.
// Usage: node redesign/reel-colour/reel.mjs <ffmpeg> <out.mp4>
//        node redesign/reel-colour/reel.mjs <ffmpeg> <dir> --stills 1,16,120    frames as JPG
//        node redesign/reel-colour/reel.mjs <ffmpeg> <order.jpg> --sheet        contact sheet of the order
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { W, H, FPS, DUR, CLIP, shots, GROUPS, prep } from './edit.mjs';

const [, , FF, OUT] = process.argv, arg = k => process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : null;
const cache = new Map();
async function load(id) { if (cache.has(id)) return cache.get(id); const v = await prep(id); cache.set(id, v); if (cache.size > 4) cache.delete(cache.keys().next().value); return v; }
// a fine, even grain (same noise on R, G and B, strongest in the mid-tones, none in black), new each frame
function grain(buf, seed) {
  let r = (seed * 2654435761) >>> 0; const rnd = () => { r ^= r << 13; r >>>= 0; r ^= r >>> 17; r ^= r << 5; r >>>= 0; return r / 4294967296; };
  for (let j = 0; j < buf.length; j += 3) {
    const v = (buf[j] + buf[j + 1] + buf[j + 2]) / 3; if (v < 3) continue;
    const n = (rnd() + rnd() + rnd() - 1.5) * 9 * Math.min(1, v / 40) * (1 - .5 * Math.abs(v - 128) / 128);
    for (let c = 0; c < 3; c++) buf[j + c] = Math.max(0, Math.min(255, buf[j + c] + n));
  }
}
let lastKey = null, lastBuf = null;
async function frame(time) {
  const s = shots.find(s => time < s.end) || shots.at(-1);
  let level = 1;
  if (time < 1.2) level = time / 1.2;
  if (time > DUR - 2.5) level = Math.max(0, (DUR - time) / 2.5);
  let base;
  if (lastKey === s.id) base = lastBuf; else {
    const img = await load(s.id), sc = Math.min(W / img.w, H / img.h), rw = Math.round(img.w * sc), rh = Math.round(img.h * sc);
    const part = await sharp(img.data, { raw: { width: img.w, height: img.h, channels: 3 } }).resize(rw, rh).raw().toBuffer();
    base = Buffer.alloc(W * H * 3, 0); const ox = (W - rw) >> 1, oy = (H - rh) >> 1;
    for (let y = 0; y < rh; y++) part.copy(base, ((oy + y) * W + ox) * 3, y * rw * 3, (y + 1) * rw * 3);
    lastKey = s.id; lastBuf = base;
  }
  const buf = Buffer.from(base);
  if (s.id !== 'TITLE') grain(buf, Math.round(time * FPS));
  if (level < 1) for (let j = 0; j < buf.length; j++) buf[j] = buf[j] * level;
  return buf;
}
if (process.argv.includes('--sheet')) {
  const TW = 300, TH = 200, P = 8, COLS = 8, comps = []; let x = 0, y = 0, gi = 0, gleft = GROUPS[0][1];
  const label = (t, l, tp, sz, c) => comps.push({ input: Buffer.from(`<svg width="${COLS * (TW + P)}" height="${sz + 8}"><text x="0" y="${sz}" font-family="sans-serif" font-size="${sz}" fill="${c}">${t.replace(/&/g, "&amp;")}</text></svg>`), left: l, top: tp });
  label(GROUPS[0][0], 0, y, 22, '#fff'); y += 32;
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    if (s.id !== 'TITLE' && gleft === 0) { gi++; gleft = GROUPS[gi][1]; if (x) { x = 0; y += TH + 30; } label(GROUPS[gi][0], 0, y, 22, '#fff'); y += 32; }
    const im = await sharp((await import('./edit.mjs')).src(s.id)).rotate().resize(TW, TH, { fit: 'inside' }).jpeg().toBuffer();
    comps.push({ input: im, left: x * (TW + P), top: y });
    label(`${s.start.toFixed(1)}s  ${(s.end - s.start).toFixed(1)}s  ${s.id}`, x * (TW + P), y + TH + 2, 13, '#aaa');
    gleft--; x++; if (x === COLS) { x = 0; y += TH + 30; }
  }
  y += TH + 30;
  await sharp({ create: { width: COLS * (TW + P), height: y, channels: 3, background: '#111' } }).composite(comps).jpeg({ quality: 82 }).toFile(OUT);
  console.log('wrote', OUT);
} else if (arg('--stills')) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const t of arg('--stills').split(',').map(Number)) await sharp(await frame(t), { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 85 }).toFile(path.join(OUT, `t${t.toFixed(2)}.jpg`));
} else {
  const ff = spawn(FF, ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-',
    '-ss', String(CLIP.start), '-t', String(CLIP.dur), '-i', CLIP.file, '-map', '0:v', '-map', '1:a',
    '-af', `afade=t=in:d=${CLIP.fadeIn},afade=t=out:st=${CLIP.dur - CLIP.fadeOut}:d=${CLIP.fadeOut}:curve=qsin`,
    '-c:v', 'libx264', '-preset', 'slow', '-tune', 'grain', '-crf', '20', '-maxrate', '30M', '-bufsize', '60M', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '256k', '-t', String(DUR), '-movflags', '+faststart', OUT], { stdio: ['pipe', 'inherit', 'inherit'] });
  const N = Math.ceil(DUR * FPS);
  for (let f = 0; f < N; f++) { if (!ff.stdin.write(await frame(f / FPS))) await new Promise(r => ff.stdin.once('drain', r)); if (f % 600 === 0) console.log(`frame ${f}/${N}`); }
  ff.stdin.end(); await new Promise(r => ff.on('close', r)); console.log('wrote', OUT);
}
