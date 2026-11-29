// Cut times from the music's repeating pattern (pattern.json, made by pattern.mjs).
// In each repeating section, one cut per repeat: the repeat length L(t) comes from the self-similarity analysis
// (best lag within the section's range), and a dynamic-programming tracker places each cut on the strongest attack
// near where the next repeat should start, letting L drift slowly (Ellis-style beat tracking, one "beat" = one repeat).
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const PJ = JSON.parse(fs.readFileSync(path.join(ROOT, 'redesign/reel/pattern.json'), 'utf8'));
const { fps, lags, rows } = PJ;

// onset envelope: how sharply the saxophone's band (250–2000 Hz) gets louder (dB rise over ~46 ms). Each repeat
// opens with the sax's falling run (a high note dropping an octave), so the cut lands where that high note hits.
const loud = PJ.sax, n = loud.length;
const rise = loud.map((v, i) => Math.max(0, v - (loud[i - 2] ?? v)));
const sm = rise.map((_, i) => ((rise[i - 1] || 0) + 2 * rise[i] + (rise[i + 1] || 0)) / 4);
const mean = sm.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(sm.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
const onset = sm.map(v => Math.max(0, (v - mean) / sd));

// repeat length at time t, searched within [lo, hi] s
export function period(t, lo, hi) {
  let row = rows[0]; for (const r of rows) if (Math.abs(r.t - t) < Math.abs(row.t - t)) row = r;
  let best = -1, L = (lo + hi) / 2;
  lags.forEach((l, i) => { if (l >= lo && l <= hi && row.r[i] > best) { best = row.r[i]; L = l; } });
  return { L, sim: best };
}

// one cut per repeat between a and b (s); lo/hi bound the repeat length; tight = how strictly it keeps time
export function track(a, b, lo, hi, tight = 300) {
  const fa = Math.round(a * fps), fb = Math.min(n - 1, Math.round(b * fps));
  const score = new Float64Array(fb - fa + 1), back = new Int32Array(fb - fa + 1).fill(-1);
  for (let f = fa; f <= fb; f++) {
    const L = period(f / fps, lo, hi).L * fps, i = f - fa;
    let best = -Infinity, arg = -1;
    for (let p = Math.round(f - 1.35 * L); p <= Math.round(f - .7 * L); p++) {
      if (p < fa) continue;
      const v = score[p - fa] - tight * Math.log((f - p) / L) ** 2;
      if (v > best) { best = v; arg = p; }
    }
    // a section may start on any attack within its first repeat
    if (arg < 0 || (f - fa < L && onset[f] > best + onset[f])) { score[i] = onset[f]; back[i] = -1; }
    else { score[i] = onset[f] + best; back[i] = arg - fa; }
  }
  // end on the best-scoring frame within the last repeat
  const Lend = period(b, lo, hi).L * fps;
  let end = fb - fa; for (let i = Math.max(0, Math.round(fb - fa - Lend)); i <= fb - fa; i++) if (score[i] > score[end]) end = i;
  // each cut moves back to where its note starts (the rise peaks partway into the note)
  const out = [];
  for (let i = end; i >= 0; i = back[i]) { let f = i + fa; for (let k = 0; k < 4 && f > 0 && loud[f - 1] < loud[f] - .5; k++) f--; out.push(+(f / fps).toFixed(3)); }
  return out.reverse();
}

if (process.argv[1] && process.argv[1].endsWith('cuts.mjs')) {
  for (const [a, b, lo, hi] of [[2.3, 31.3, .9, 1.25], [31.3, 36.2, 1.1, 1.5], [38.3, 61.6, .7, .92], [70.2, 74.9, 1, 1.3]]) {
    const c = track(a, b, lo, hi), d = c.slice(1).map((t, i) => (t - c[i]).toFixed(2));
    console.log(`${a}–${b}: ${c.length} cuts\n  ${c.map(t => t.toFixed(2)).join(' ')}\n  gaps ${d.join(' ')}`);
  }
}
