// Local volume peaks in the music: loudness envelope (dB, ~12 ms hops), a peak is a local maximum that stands
// clearly above the dip before it (prominence). Usage: node peaks.mjs <mono f32le 22050 Hz> [out.json]
import fs from 'fs';
const [, , pcm, out] = process.argv, SR = 22050, HOP = 256, WIN = 512;
const b = fs.readFileSync(pcm), x = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
const n = Math.floor((x.length - WIN) / HOP), fps = SR / HOP, db = new Float32Array(n);
for (let f = 0; f < n; f++) { let s = 0; for (let i = f * HOP; i < f * HOP + WIN; i++) s += x[i] * x[i]; db[f] = 10 * Math.log10(s / WIN + 1e-9); }
const env = db.map((_, f) => { let s = 0, c = 0; for (let k = -2; k <= 2; k++) if (db[f + k] !== undefined) { s += db[f + k]; c++; } return s / c; });
const R = Math.round(.12 * fps), BACK = Math.round(.35 * fps);
const peaks = [];
for (let f = 1; f < n - 1; f++) {
  let isMax = true; for (let k = f - R; k <= f + R; k++) if (k >= 0 && k < n && env[k] > env[f]) { isMax = false; break; }
  if (!isMax) continue;
  let lo = Infinity, li = f; for (let k = Math.max(0, f - BACK); k < f; k++) if (env[k] < lo) { lo = env[k]; li = k; }
  // cut where the rise gets going (30% of the way up), so the photo lands with the attack, not after the swell
  let on = li; while (on < f && env[on] < lo + .3 * (env[f] - lo)) on++;
  peaks.push({ t: +(on / fps).toFixed(3), top: +(f / fps).toFixed(3), prom: +(env[f] - lo).toFixed(2), level: +env[f].toFixed(1) });
}
const sec = []; for (let s = 0; s < Math.ceil(n / fps); s++) { let m = -99; for (let f = Math.floor(s * fps); f < Math.min(n, (s + 1) * fps); f++) m = Math.max(m, env[f]); sec.push(+m.toFixed(1)); }
if (out) fs.writeFileSync(out, JSON.stringify({ peaks, loudPerSecond: sec }));
for (const th of [2, 3, 4, 6, 8]) console.log('prominence >', th, 'dB:', peaks.filter(p => p.prom > th).length, 'peaks');
