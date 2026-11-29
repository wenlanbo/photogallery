// Beats and bars of the colour reel's clip. Usage: node beats.mjs <mono f32le 22050 Hz of the clip> [out.json]
// Onset envelope = spectral flux (hop 256, ~86 per s); tempo = autocorrelation of the onsets in the groove;
// beats = dynamic-programming tracker (Ellis 2007); bar phase = which of the 4 beat positions carries the kick.
import fs from 'fs';
const [, , pcm, out] = process.argv, SR = 22050, N = 1024, HOP = 256, fps = SR / HOP;
const b = fs.readFileSync(pcm), x = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
function fft(re, im) { const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const h = i + k + len / 2, vr = re[h] * cr - im[h] * ci, vi = re[h] * ci + im[h] * cr;
      re[h] = re[i + k] - vr; im[h] = im[i + k] - vi; re[i + k] += vr; im[i + k] += vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } }
const nF = Math.floor((x.length - N) / HOP), win = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N));
const flux = new Float64Array(nF), kick = new Float64Array(nF), loud = new Float64Array(nF); let prev = null;
for (let f = 0; f < nF; f++) {
  const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = x[f * HOP + i] * win[i]; fft(re, im);
  const mag = new Float64Array(N / 2); let lo = 0, tot = 0;
  for (let k = 1; k < N / 2; k++) { const p = re[k] ** 2 + im[k] ** 2; mag[k] = Math.log1p(100 * Math.sqrt(p)); tot += p; if (k * SR / N < 150) lo += p; }
  loud[f] = 10 * Math.log10(tot + 1e-9); kick[f] = 10 * Math.log10(lo + 1e-9);
  if (prev) { let s = 0; for (let k = 1; k < N / 2; k++) s += Math.max(0, mag[k] - prev[k]); flux[f] = s; } prev = mag;
}
// normalise onset: subtract local mean (1 s), clip at 0, unit sd
const on = new Float64Array(nF); { const w = Math.round(fps / 2); for (let f = 0; f < nF; f++) { let s = 0, c = 0; for (let g = Math.max(0, f - w); g < Math.min(nF, f + w); g++) { s += flux[g]; c++; } on[f] = Math.max(0, flux[f] - s / c); } }
{ const m = on.reduce((a, b) => a + b) / nF, sd = Math.sqrt(on.reduce((a, b) => a + (b - m) ** 2, 0) / nF); for (let f = 0; f < nF; f++) on[f] /= sd; }
const kr = new Float64Array(nF); for (let f = 2; f < nF; f++) kr[f] = Math.max(0, kick[f] - kick[f - 2]);
// tempo in a window
function tempo(a, b) { const fa = Math.round(a * fps), fb = Math.round(b * fps); let best = -1, L = 0; const sc = [];
  for (let l = Math.round(fps * 60 / 180); l <= Math.round(fps * 60 / 70); l++) { let r = 0; for (let f = fa + l; f < fb; f++) r += on[f] * on[f - l];
    const bpm = 60 * fps / l, w = Math.exp(-.5 * (Math.log2(bpm / 120) / .9) ** 2); r *= w; sc.push([bpm, r]); if (r > best) { best = r; L = l; } }
  // parabolic refine
  return 60 * fps / L; }
const T = { groove: tempo(16, 115), g1: tempo(16, 50), g2: tempo(50, 85), g3: tempo(85, 115), intro: tempo(0, 14), outro: tempo(117, 142) };
console.log('tempo', Object.entries(T).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  '));
// DP beat tracker over [a,b] with period P (s)
function track(a, b, P, tight = 100) { const fa = Math.round(a * fps), fb = Math.round(b * fps), L = P * fps; const n = fb - fa;
  const sc = new Float64Array(n), bk = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) { let best = -Infinity, arg = -1; for (let p = Math.round(i - 2 * L); p <= Math.round(i - L / 2); p++) { if (p < 0) continue; const v = sc[p] - tight * Math.log((i - p) / L) ** 2; if (v > best) { best = v; arg = p; } }
    if (arg < 0 || best < 0) { sc[i] = on[fa + i]; bk[i] = -1; } else { sc[i] = on[fa + i] + best; bk[i] = arg; } }
  let e = n - 1; for (let i = Math.max(0, Math.round(n - L)); i < n; i++) if (sc[i] > sc[e]) e = i;
  const o = []; for (let i = e; i >= 0; i = bk[i]) o.push((i + fa) / fps); return o.reverse(); }
const P = 60 / T.groove;
const beats = track(14.6, 116.2, P);
const gaps = beats.slice(1).map((t, i) => t - beats[i]);
console.log('beats', beats.length, 'first', beats.slice(0, 6).map(t => t.toFixed(2)).join(' '), 'last', beats.slice(-4).map(t => t.toFixed(2)).join(' '));
console.log('gap min/med/max', Math.min(...gaps).toFixed(3), gaps.slice().sort()[gaps.length >> 1].toFixed(3), Math.max(...gaps).toFixed(3));
// bar phase: kick rise and onset at each of the 4 positions
const at = (arr, t) => { const f = Math.round(t * fps); let m = 0; for (let g = f - 3; g <= f + 3; g++) m = Math.max(m, arr[g] || 0); return m; };
const ph = [0, 1, 2, 3].map(p => { let k = 0, o = 0, c = 0; for (let i = p; i < beats.length; i += 4) { k += at(kr, beats[i]); o += at(on, beats[i]); c++; } return [(k / c).toFixed(2), (o / c).toFixed(2)]; });
console.log('phase kick/onset', ph.map((v, i) => `${i}:${v.join('/')}`).join('  '));
// section novelty: loudness per 4 beats
let s = ''; for (let i = 0; i + 4 <= beats.length; i += 4) { const fa = Math.round(beats[i] * fps), fb = Math.round(beats[i + 4 > beats.length - 1 ? beats.length - 1 : i + 4] * fps); let m = 0; for (let f = fa; f < fb; f++) m += loud[f]; s += `${beats[i].toFixed(1)}:${(m / (fb - fa)).toFixed(0)} `; } console.log(s);
if (out) fs.writeFileSync(out, JSON.stringify({ fps, tempo: T, beats: beats.map(t => +t.toFixed(3)), on: [...on].map(v => +v.toFixed(2)), loud: [...loud].map(v => +v.toFixed(1)), kick: [...kr].map(v => +v.toFixed(1)) }));
