// Frame renderers for the black & white film reel (1920×1080). No browser: sharp + raw buffers.
// Three directions share this file; each render*() returns a sharp-ready PNG/raw Buffer for time t.
import sharp from 'sharp';
import fs from 'fs';

export const W = 1920, H = 1080;
const ROOT = new URL('../../', import.meta.url).pathname;
export const photo = id => `${ROOT}photos/l/${id}.jpg`;
const FG = [235, 232, 225];            // site silver --fg
const cache = new Map();

// deterministic random
export function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = x => (x = clamp(x), x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// grayscale pixels of a photo fitted into w×h (inside)
export async function grey(id, w, h) {
  const k = `${id}|${w}|${h}`; if (cache.has(k)) return cache.get(k);
  const { data, info } = await sharp(photo(id)).greyscale().resize(w, h, { fit: 'inside' }).raw().toBuffer({ resolveWithObject: true });
  const v = { data, w: info.width, h: info.height }; cache.set(k, v); return v;
}
export async function fitted(id, w, h, opts = {}) {  // RGB buffer of the print, fitted inside w×h
  const { data: g, info } = await sharp(photo(id)).greyscale().resize(w, h, { fit: opts.cover ? 'cover' : 'inside' })
    .raw().toBuffer({ resolveWithObject: true });
  const c = info.channels, data = Buffer.alloc(info.width * info.height * 3);   // expand grey to RGB
  for (let i = 0, j = 0; i < g.length; i += c, j += 3) data[j] = data[j + 1] = data[j + 2] = g[i];
  return { data, w: info.width, h: info.height };
}

// ---------- A · Develop: grains drift in and settle into the print ----------
export async function grains(id, box, n, seed) {
  const k = `g|${id}|${box.w}|${n}|${seed}`; if (cache.has(k)) return cache.get(k);
  const g = await grey(id, box.w, box.h);
  const hist = new Uint32Array(256); for (const v of g.data) hist[v]++;
  let lo = 0, hi = 255, acc = 0; const N = g.data.length;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc < N * .03) lo = i; if (acc < N * .99) hi = i; }
  const cdf = new Float64Array(N); let s = 0;
  for (let i = 0; i < N; i++) { const L = clamp((g.data[i] - lo) / Math.max(1, hi - lo)); s += Math.pow(L, 1.4) + .002; cdf[i] = s; }
  const r = rng(seed), ox = box.x + (box.w - g.w) / 2, oy = box.y + (box.h - g.h) / 2;
  const P = new Float32Array(n * 5);
  for (let j = 0; j < n; j++) {
    const u = r() * s; let a = 0, b = N - 1; while (a < b) { const m = (a + b) >> 1; if (cdf[m] < u) a = m + 1; else b = m; }
    const tx = ox + (a % g.w) + r(), ty = oy + Math.floor(a / g.w) + r();
    const ang = r() * 6.283, rad = 120 + r() * 700;
    P.set([tx, ty, tx + Math.cos(ang) * rad, ty + Math.sin(ang) * rad * .6, r()], j * 5);
  }
  const v = { P, n, g, ox, oy }; cache.set(k, v); return v;
}
// p: 0 scattered → 1 settled. print: 0..1 crossfade to the real print. out: 0..1 grains blow away
export async function renderDevelop(id, p, print = 0, out = 0, seed = 7) {
  const box = { x: 210, y: 90, w: 1500, h: 900 };
  const G = await grains(id, box, 220000, seed);
  const acc = new Float32Array(W * H);
  const { P, n } = G;
  for (let j = 0; j < n; j++) {
    const o = j * 5, d = P[o + 4] * .45;                // per-grain delay
    const q = ease((p - d) / .55), z = ease((out - d * .6) / .6);
    let x = P[o + 2] + (P[o] - P[o + 2]) * q, y = P[o + 3] + (P[o + 1] - P[o + 3]) * q;
    if (z > 0) { x += (P[o + 2] - P[o]) * z * 1.4; y += (P[o + 3] - P[o + 1]) * z * 1.4 - z * 120; }
    const xi = x | 0, yi = y | 0; if (xi < 0 || yi < 0 || xi >= W - 1 || yi >= H - 1) continue;
    const a = (.55 + .45 * q) * (1 - z);
    acc[yi * W + xi] += a; acc[yi * W + xi + 1] += a * .35; acc[(yi + 1) * W + xi] += a * .35;
  }
  const buf = Buffer.alloc(W * H * 3, 0);
  for (let i = 0; i < W * H; i++) { const t = 1 - Math.exp(-acc[i] * 1.25); if (t > .004) { buf[i * 3] = 10 + t * (FG[0] - 10); buf[i * 3 + 1] = 10 + t * (FG[1] - 10); buf[i * 3 + 2] = 9 + t * (FG[2] - 9); } else { buf[i * 3] = 10; buf[i * 3 + 1] = 10; buf[i * 3 + 2] = 9; } }
  if (print > 0) {
    const f = await fitted(id, box.w, box.h), x0 = Math.round(box.x + (box.w - f.w) / 2), y0 = Math.round(box.y + (box.h - f.h) / 2);
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
      const si = (y * f.w + x) * 3, di = ((y0 + y) * W + x0 + x) * 3;
      for (let c = 0; c < 3; c++) buf[di + c] = buf[di + c] + (f.data[si + c] * FG[c] / 255 - buf[di + c]) * print;
    }
  }
  return sharp(buf, { raw: { width: W, height: H, channels: 3 } });
}

// ---------- B · Light table: negatives on a strip, a loupe, push in to the positive ----------
export async function frameOf(id) { const m = id.match(/(\d{2})$/); return m ? String(+m[1]) : ''; }
async function negative(id, w, h) {
  const { data, info } = await sharp(photo(id)).greyscale().resize(w, h, { fit: 'cover' }).negate().linear(.82, 28).raw().toBuffer({ resolveWithObject: true });
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 1 } }).toColourspace('srgb').png().toBuffer();
}
// zoom: 0 = whole strip, 1 = frame `focus` fills the screen. loupe: {x,y,r} or null
export async function renderLightTable(ids, focus, zoom, loupe) {
  const fw = 540, fh = 360, gap = 46, stripH = fh + 150, n = ids.length;
  const stripW = n * (fw + gap) + gap, SW = stripW + 400, SH = 1400;
  const sx = 200, sy = (SH - stripH) / 2;
  const holes = []; for (let x = sx + 14; x < sx + stripW - 20; x += 36) holes.push(`<rect x="${x}" y="${sy + 22}" width="18" height="26" rx="4" fill="#fbfaf6"/><rect x="${x}" y="${sy + stripH - 48}" width="18" height="26" rx="4" fill="#fbfaf6"/>`);
  const nums = await Promise.all(ids.map(frameOf));
  const svg = `<svg width="${SW}" height="${SH}" xmlns="http://www.w3.org/2000/svg">
    <defs><radialGradient id="lt" cx="50%" cy="50%" r="70%"><stop offset="0" stop-color="#fdfcf8"/><stop offset="1" stop-color="#e9e6dd"/></radialGradient></defs>
    <rect width="100%" height="100%" fill="url(#lt)"/>
    <rect x="${sx}" y="${sy}" width="${stripW}" height="${stripH}" fill="#1b1916"/>${holes.join('')}
    ${ids.map((_, i) => `<text x="${sx + gap + i * (fw + gap) + 6}" y="${sy + stripH - 58}" font-family="Martian Mono" font-size="17" fill="#d9a441" opacity=".9">${nums[i]} ▸</text>`).join('')}
  </svg>`;
  const layers = [];
  for (const [i, id] of ids.entries()) layers.push({ input: await negative(id, fw, fh), left: sx + gap + i * (fw + gap), top: sy + 75 });
  let sheet = await sharp(Buffer.from(svg)).composite(layers).png().toBuffer();
  // camera: from whole strip to the focus frame
  const fx = sx + gap + focus * (fw + gap) + fw / 2, fy = sy + 75 + fh / 2;
  const z = ease(zoom), viewW0 = SW * .82, viewW1 = fw * 1.04;
  const vw = viewW0 + (viewW1 - viewW0) * z, vh = vw * H / W;
  const cx = SW / 2 + (fx - SW / 2) * z, cy = SH / 2 + (fy - SH / 2) * z;
  const left = Math.round(clamp(cx - vw / 2, 0, SW - vw)), top = Math.round(clamp(cy - vh / 2, 0, SH - vh));
  const base = await sharp(sheet).extract({ left, top, width: Math.round(vw), height: Math.round(vh) }).resize(W, H).png().toBuffer();
  const comp = [];
  // as we arrive, the negative turns positive
  if (zoom > .7) {
    const k = clamp((zoom - .7) / .3), pw = Math.round(fw * W / vw), ph = Math.round(fh * W / vw);
    const pos = await sharp(photo(ids[focus])).greyscale().resize(pw, ph, { fit: 'cover' }).toColourspace('srgb').ensureAlpha(k).png().toBuffer();
    comp.push(await clip(pos, Math.round((sx + gap + focus * (fw + gap) - left) * W / vw), Math.round((sy + 75 - top) * W / vw)));
  }
  if (loupe) {
    const r = loupe.r, src = await sharp(photo(loupe.id)).greyscale().resize(Math.round(r * 4.2), null).toColourspace('srgb').png().toBuffer();
    const meta = await sharp(src).metadata();
    const lens = await sharp(src).extract({ left: Math.round(meta.width / 2 - r), top: Math.round(meta.height / 2 - r), width: r * 2, height: r * 2 })
      .composite([{ input: Buffer.from(`<svg width="${r * 2}" height="${r * 2}"><circle cx="${r}" cy="${r}" r="${r}" fill="#fff"/></svg>`), blend: 'dest-in' }]).png().toBuffer();
    const ring = Buffer.from(`<svg width="${r * 2 + 60}" height="${r * 2 + 60}"><circle cx="${r + 30}" cy="${r + 34}" r="${r + 14}" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="22"/><circle cx="${r + 30}" cy="${r + 30}" r="${r + 9}" fill="none" stroke="#141312" stroke-width="18"/><circle cx="${r + 30}" cy="${r + 30}" r="${r}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2"/></svg>`);
    comp.push({ input: lens, left: loupe.x - r, top: loupe.y - r }, { input: ring, left: loupe.x - r - 30, top: loupe.y - r - 30 });
  }
  return sharp(base).composite(comp);
}
// crop an overlay so it fits inside the W×H frame (sharp rejects overlays that spill over)
async function clip(input, left, top) {
  const m = await sharp(input).metadata(), x0 = Math.max(0, -left), y0 = Math.max(0, -top);
  const w = Math.min(m.width - x0, W - Math.max(0, left)), h = Math.min(m.height - y0, H - Math.max(0, top));
  return { input: await sharp(input).extract({ left: x0, top: y0, width: w, height: h }).png().toBuffer(), left: Math.max(0, left), top: Math.max(0, top) };
}

// ---------- C · Projector: hard cuts on the beat, gate, flicker, dust ----------
export async function renderProjector(id, t, seed = 1, cut = 0) {
  const r = rng(seed * 9973 + Math.floor(t * 24)), weaveX = (r() - .5) * 3, weaveY = (r() - .5) * 4;
  const flick = 1 + (r() - .5) * .07 - cut * .35;
  const f = await sharp(photo(id)).greyscale().resize(1760, 1000, { fit: 'inside' }).modulate({ brightness: flick }).linear(1.08, -8).toColourspace('srgb').png().toBuffer();
  const m = await sharp(f).metadata();
  const gate = Buffer.from(`<svg width="${m.width}" height="${m.height}"><rect width="100%" height="100%" rx="26" fill="#fff"/></svg>`);
  const framed = await sharp(f).composite([{ input: gate, blend: 'dest-in' }]).png().toBuffer();
  const dust = []; for (let i = 0; i < 9; i++) { const x = r() * W, y = r() * H, s = r() * 3 + .6; dust.push(r() < .6 ? `<circle cx="${x}" cy="${y}" r="${s}" fill="#000" opacity=".7"/>` : `<path d="M${x} ${y}q${(r() - .5) * 30} ${r() * 20} ${(r() - .5) * 50} ${r() * 40}" stroke="#fff" stroke-opacity=".55" fill="none" stroke-width="${s * .6}"/>`); }
  if (r() < .3) dust.push(`<line x1="${r() * W}" y1="0" x2="${r() * W}" y2="${H}" stroke="#fff" stroke-opacity=".12" stroke-width="1.2"/>`);
  const over = Buffer.from(`<svg width="${W}" height="${H}"><defs><radialGradient id="v" cx="50%" cy="50%" r="62%"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#v)"/>${dust.join('')}</svg>`);
  return sharp({ create: { width: W, height: H, channels: 3, background: '#050505' } })
    .composite([{ input: framed, left: Math.round((W - m.width) / 2 + weaveX), top: Math.round((H - m.height) / 2 + weaveY) }, { input: over }]);
}
export function titleCard(lines, sub, op = 1) {
  return sharp({ create: { width: W, height: H, channels: 3, background: '#050505' } }).composite([{ input: Buffer.from(
    `<svg width="${W}" height="${H}"><text x="50%" y="56%" text-anchor="middle" font-family="Big Shoulders Display" font-weight="900" font-size="300" letter-spacing="6" fill="#ebe8e1" opacity="${op}">${lines}</text>
     <text x="50%" y="70%" text-anchor="middle" font-family="Martian Mono" font-weight="300" font-size="26" letter-spacing="10" fill="#ebe8e1" opacity="${op * .75}">${sub}</text></svg>`) }]);
}
