// Black & white film reel, cut to bg.m4a (110.3 BPM). Pure photographs, still frames, hard cuts on the beat.
// Usage: node redesign/reel/reel.mjs <ffmpeg> <audio> <out.mp4>          full render
//        node redesign/reel/reel.mjs <ffmpeg> <audio> <dir> --stills 1,22,40,63.1   frames as JPG
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const [, , FF, AUDIO, OUT] = process.argv;
const stillsArg = process.argv.includes('--stills') ? process.argv[process.argv.indexOf('--stills') + 1] : null;
import { ROOT, B, W, H, FPS, P, DUR, shots, src, HIT, prep } from './edit.mjs';

const cache = new Map();
async function load(id) {
  if (cache.has(id)) return cache.get(id);
  const v = await prep(id); cache.set(id, v);
  if (cache.size > 6) cache.delete(cache.keys().next().value);
  return v;
}
// one even layer of film grain over every photo (new pattern each frame, strongest in the mid-tones, none in pure black)
function grain(buf, seed) {
  let r = (seed * 2654435761) >>> 0;
  const rnd = () => { r ^= r << 13; r >>>= 0; r ^= r >>> 17; r ^= r << 5; r >>>= 0; return r / 4294967296; };
  for (let j = 0; j < buf.length; j++) {
    const v = buf[j]; if (v < 3) continue;
    const m = Math.min(1, v / 40) * (1 - .5 * Math.abs(v - 128) / 128);
    const n = (rnd() + rnd() + rnd() - 1.5) * 14 * m;
    buf[j] = Math.max(0, Math.min(255, v + n));
  }
}
const ease = x => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

async function frame(time) {
  const i = shots.findIndex(s => time < s.end); const s = shots[i < 0 ? shots.length - 1 : i];
  let level = 1;
  if (time < 1.2) level = time / 1.2;                                  // fade in
  if (time > DUR - 1.6) level = Math.max(0, (DUR - time) / 1.6);         // the end card fades out with the music
  if (!s.id || level <= 0) return Buffer.alloc(W * H, 0);
  const img = await load(s.id);
    const z = 1, dx = 0;                                                   // still frames, hard cuts only
  const base = Math.min(W / img.w, H / img.h);   // every photo whole, never cropped or enlarged per shot: same framing on every cut, no zoom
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
  const flash = s.id === '000055950005' && Math.abs(s.start - HIT) < .01 ? Math.max(0, 1 - (time - s.start) / .12) : 0;
  if (level < 1 || flash > 0) for (let j = 0; j < buf.length; j++) buf[j] = Math.min(255, buf[j] * level + flash * 200);
  if (s.id !== 'TITLE') grain(buf, Math.round(time * FPS));
  return buf;
}

if (stillsArg) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const ts of stillsArg.split(',').map(Number)) await sharp(await frame(ts), { raw: { width: W, height: H, channels: 1 } }).jpeg({ quality: 85 }).toFile(path.join(OUT, `t${ts.toFixed(2)}.jpg`));
  console.log(shots.length, 'shots; last ends', shots.at(-1).end.toFixed(2));
  for (const s of shots) console.log(s.start.toFixed(2).padStart(6), (s.end - s.start).toFixed(2).padStart(5), s.id || '(black)');
} else {
  const ff = spawn(FF, ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-',
    '-i', AUDIO, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'slow', '-tune', 'grain', '-crf', '21', '-maxrate', '30M', '-bufsize', '60M', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '256k', '-t', String(DUR), '-movflags', '+faststart', OUT], { stdio: ['pipe', 'inherit', 'inherit'] });
  const N = Math.ceil(DUR * FPS);
  for (let f = 0; f < N; f++) {
    const ok = ff.stdin.write(await frame(f / FPS));
    if (!ok) await new Promise(r => ff.stdin.once('drain', r));
    if (f % 300 === 0) console.log(`frame ${f}/${N}`);
  }
  ff.stdin.end(); await new Promise(r => ff.on('close', r)); console.log('wrote', OUT);
}
