// local tempo + onset density over time (does the music speed up?)
import fs from 'fs';
const [, , pcm] = process.argv, SR = 22050, HOP = 256, WIN = 1024;
const b = fs.readFileSync(pcm), x = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
const nF = Math.floor((x.length - WIN) / HOP), flux = new Float32Array(nF); let prev = 0, lp = 0;
for (let f = 0; f < nF; f++) { let e = 0; for (let i = f * HOP; i < f * HOP + WIN; i++) { lp += .3 * (x[i] - lp); const h = x[i] - lp; e += h * h; } const L = Math.log1p(e * 1000); flux[f] = Math.max(0, L - prev); prev = L; }
const fps = SR / HOP, win = Math.round(10 * fps);
const mean = flux.reduce((a, c) => a + c, 0) / nF; const thr = mean * 2.2;
for (let s = 0; s + 10 <= nF / fps; s += 5) {
  const a = Math.round(s * fps), seg = flux.slice(a, a + win);
  let best = 0, bl = 0; for (let lag = Math.round(fps * 60 / 200); lag <= Math.round(fps * 60 / 50); lag++) { let c = 0; for (let i = lag; i < seg.length; i++) c += seg[i] * seg[i - lag]; c /= (seg.length - lag); if (c > best) { best = c; bl = lag; } }
  let on = 0; for (let i = 1; i < seg.length - 1; i++) if (seg[i] > thr && seg[i] >= seg[i - 1] && seg[i] >= seg[i + 1]) on++;
  console.log(`${String(s).padStart(2)}–${s + 10}s  tempo≈${(60 * fps / bl).toFixed(0).padStart(3)} bpm  onsets/s ${(on / 10).toFixed(1)}`);
}
