// Tempo + beat grid + energy sections from mono float32 PCM (22050 Hz).
import fs from 'fs';
const [, , pcm, out] = process.argv, SR = 22050, HOP = 256, WIN = 1024;
const b = fs.readFileSync(pcm), x = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
const nF = Math.floor((x.length - WIN) / HOP), rms = new Float32Array(nF), flux = new Float32Array(nF);
// spectral-ish flux via band energies (simple: energy diff of 4 filtered bands using one-pole filters)
let lp = 0, hp = 0, prevE = [0, 0, 0];
for (let f = 0; f < nF; f++) {
  let e = [0, 0, 0], s = 0;
  for (let i = f * HOP; i < f * HOP + WIN; i++) { const v = x[i]; s += v * v; lp += .05 * (v - lp); hp = v - lp; e[0] += lp * lp; e[1] += hp * hp; e[2] += v * v; }
  rms[f] = Math.sqrt(s / WIN);
  let fl = 0; for (let k = 0; k < 3; k++) { const L = Math.log1p(e[k] * 100); fl += Math.max(0, L - prevE[k]); prevE[k] = L; }
  flux[f] = fl;
}
const fps = SR / HOP;
// tempo by autocorrelation of flux, 70–180 bpm
let best = 0, bestLag = 0;
for (let lag = Math.round(fps * 60 / 180); lag <= Math.round(fps * 60 / 70); lag++) { let c = 0; for (let i = lag; i < nF; i++) c += flux[i] * flux[i - lag]; if (c > best) { best = c; bestLag = lag; } }
// fine fit: sub-frame period and phase that put the most onset energy on the grid (smoothed flux)
const sf = flux.map((_, i) => (flux[i - 1] || 0) * .5 + flux[i] + (flux[i + 1] || 0) * .5);
const at = t => { const f = t * fps, i = Math.floor(f), r = f - i; return i + 1 < nF && i >= 0 ? sf[i] * (1 - r) + sf[i + 1] * r : 0; };
let fit = { sc: 0 };
for (let per = 60 / 125; per <= 60 / 105; per += .0002) for (let ph = 0; ph < per; ph += .004) {
  let sc = 0, n = 0; for (let t = ph; t < x.length / SR; t += per) { sc += at(t); n++; } sc /= n;
  if (sc > fit.sc) fit = { sc, per, ph };
}
const period = fit.per, bpm = 60 / period;
// phase: offset maximizing flux on the grid
const bph = fit.ph * fps;
const beats = []; for (let t = bph / fps; t < x.length / SR; t += period) beats.push(+t.toFixed(3));
// energy per second (normalised) to see sections
const sec = []; for (let s = 0; s < Math.floor(x.length / SR); s++) { let m = 0, c = 0; for (let f = Math.floor(s * fps); f < Math.floor((s + 1) * fps) && f < nF; f++) { m += rms[f]; c++; } sec.push(m / c); }
const mx = Math.max(...sec); const energy = sec.map(v => +(v / mx).toFixed(2));
// onset strength at each beat (max flux within ±40 ms), downbeat phase, strongest hits
const near = t => { let m = 0; for (let f = Math.round((t - .04) * fps); f <= Math.round((t + .04) * fps); f++) if (f >= 0 && f < nF) m = Math.max(m, flux[f]); return m; };
const strength = beats.map(near), sm = Math.max(...strength);
let dph = 0, dbest = 0; for (let ph = 0; ph < 4; ph++) { let c = 0; for (let i = ph; i < beats.length; i += 4) c += strength[i]; if (c > dbest) { dbest = c; dph = ph; } }
const on = [], offb = []; for (let f = 0; f < nF; f++) { const t = f / fps, k = Math.round((t - bph / fps) / period), d = Math.abs(t - (bph / fps + k * period)); (d < .05 ? on : offb).push(flux[f]); }
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
console.log('on-beat vs off-beat flux', avg(on).toFixed(3), avg(offb).toFixed(3), 'downbeat phase', dph);
const hits = [...flux.keys()].sort((a, b) => flux[b] - flux[a]).slice(0, 400).map(f => f / fps).filter((t, i, a) => a.findIndex(u => Math.abs(u - t) < 1.5) === i).slice(0, 10).sort((a, b) => a - b);
console.log('strongest hits (s)', hits.map(t => t.toFixed(2)).join(' '));
fs.writeFileSync(out, JSON.stringify({ bpm: +bpm.toFixed(2), period: +period.toFixed(4), duration: +(x.length / SR).toFixed(3), beats, downbeat: dph, strength: strength.map(v => +(v / sm).toFixed(2)), hits: hits.map(t => +t.toFixed(3)), energy }, null, 1));
console.log('bpm', bpm.toFixed(1), 'beats', beats.length, 'first', beats[0]);
console.log('energy/s', energy.map(e => Math.round(e * 9)).join(''));
