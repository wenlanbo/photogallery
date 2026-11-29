// Find the music's repeating pattern: how long one repeat is in each part of the song, and where each repeat starts.
// Features: chroma (which notes sound) + band loudness, per 23 ms frame. Repetition: the audio compared with itself
// shifted by a lag; the lag where it matches best (in a sliding window) is the pattern length there.
// Usage: node pattern.mjs <mono f32le 22050 Hz> [out.json] [min lag s] [max lag s]
import fs from 'fs';
const [, , pcm, out, LMIN = .3, LMAX = 3] = process.argv.map((v, i) => i > 3 ? +v : v), SR = 22050, N = 2048, HOP = 512, fps = SR / HOP;
const b = fs.readFileSync(pcm), x = new Float32Array(b.buffer, b.byteOffset, b.length / 4);

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) { const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
  }
}
const nF = Math.floor((x.length - N) / HOP), win = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N));
const BANDS = [60, 150, 400, 1000, 2500, 6000, 11000];
const feat = [], loud = new Float32Array(nF), flux = new Float32Array(nF), sax = new Float32Array(nF);
let prevMag = null;
for (let f = 0; f < nF; f++) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = x[f * HOP + i] * win[i];
  fft(re, im);
  const chroma = new Float64Array(12), band = new Float64Array(BANDS.length - 1);
  let tot = 0, midE = 0;
  const mag = new Float64Array(N / 2);
  for (let k = 1; k < N / 2; k++) {
    const hz = k * SR / N, p = re[k] * re[k] + im[k] * im[k]; tot += p; mag[k] = Math.log1p(100 * Math.sqrt(p));
    if (hz >= 250 && hz < 2000) midE += p;   // the saxophone's range (drums sit below and above)
    if (hz > 55 && hz < 4200) chroma[((Math.round(12 * Math.log2(hz / 440)) % 12) + 12) % 12] += Math.sqrt(p);
    for (let j = 0; j < band.length; j++) if (hz >= BANDS[j] && hz < BANDS[j + 1]) band[j] += p;
  }
  loud[f] = 10 * Math.log10(tot + 1e-9);
  sax[f] = 10 * Math.log10(midE + 1e-9);
  if (prevMag) { let fl = 0; for (let k = 1; k < N / 2; k++) fl += Math.max(0, mag[k] - prevMag[k]); flux[f] = fl; }
  prevMag = mag;
  const cm = Math.max(...chroma) || 1, v = [...chroma].map(c => c / cm);
  for (const e of band) v.push(Math.log10(e + 1e-6) / 3);
  // normalise to unit length (cosine similarity)
  const m = v.reduce((a, c) => a + c, 0) / v.length, d = v.map(c => c - m), nn = Math.hypot(...d) || 1;
  feat.push(d.map(c => c / nn));
}
const sim = (i, j) => { let s = 0; const a = feat[i], c = feat[j]; for (let k = 0; k < a.length; k++) s += a[k] * c[k]; return s; };

// local repetition: for each 3 s window (every 0.5 s), the similarity at each lag (0.3–3 s)
const W = Math.round(3 * fps), STEP = Math.round(.5 * fps), lags = [];
for (let L = Math.round(LMIN * fps); L <= Math.round(LMAX * fps); L++) lags.push(L);
const rows = [];
for (let s = 0; s + W + lags.at(-1) / 3 < nF; s += STEP) {
  const r = lags.map(L => { let t = 0, c = 0; for (let i = s; i < s + W && i + L < nF; i++) { t += sim(i, i + L); c++; } return c ? t / c : 0; });
  rows.push({ t: +((s + W / 2) / fps).toFixed(1), r });   // t = window centre
}
// report the top lags per window
for (const { t, r } of rows) {
  const pk = [];
  for (let i = 1; i < r.length - 1; i++) if (r[i] >= r[i - 1] && r[i] >= r[i + 1]) pk.push([r[i], lags[i] / fps]);
  pk.sort((a, b) => b[0] - a[0]);
  console.log(String(t).padStart(5), pk.slice(0, 5).map(([v, l]) => `${l.toFixed(2)}s(${v.toFixed(2)})`).join('  '));
}
if (out) fs.writeFileSync(out, JSON.stringify({ fps, lags: lags.map(l => +(l / fps).toFixed(3)), rows: rows.map(r => ({ t: r.t, r: r.r.map(v => +v.toFixed(3)) })), loud: [...loud].map(v => +v.toFixed(1)), flux: [...flux].map(v => +v.toFixed(2)), sax: [...sax].map(v => +v.toFixed(1)) }));
