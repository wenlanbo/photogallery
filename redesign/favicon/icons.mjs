// Favicon directions for WEN: each is a 64×64 SVG drawn from shapes (no fonts), so it renders the
// same everywhere. `node redesign/favicon/icons.mjs` writes each icon to redesign/favicon/<key>.svg
// and a comparison sheet (sizes 180/32/16, light and dark browser tabs) to redesign/favicon/sheet.png.
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const dir = path.dirname(new URL(import.meta.url).pathname);
const BG = '#0a0a09', FG = '#ebe8e1';

// the W: one heavy zigzag, top cut flat, sharp feet
const Wpts = (x0, x1, y0, y1) => { const w = x1 - x0; return [[x0, y0], [x0 + w * .25, y1], [x0 + w * .5, y0 + (y1 - y0) * .2], [x0 + w * .75, y1], [x1, y0]]; };
const line = pts => pts.map(p => p.join(',')).join(' ');
const heavyW = (x0, x1, y0, y1, sw, fill, id) => {
  const pts = Wpts(x0, x1, y0 - sw, y1);
  return `<clipPath id="${id}"><rect x="0" y="${y0}" width="64" height="64"/></clipPath>
  <polyline points="${line(pts)}" fill="none" stroke="${fill}" stroke-width="${sw}" stroke-linejoin="miter" stroke-miterlimit="10" clip-path="url(#${id})"/>`;
};

// seeded random, so the grain is the same every run
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const segDist = (px, py, [ax, ay], [bx, by]) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(px - ax - t * dx, py - ay - t * dy); };

// mask for the Silver W: the same heavy W as the other directions, rasterised at 10× (640×640)
const MASK_W = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#000"/>${heavyW(10, 54, 13, 52, 8, '#fff', 'm')}</svg>`;
const mask = await sharp(Buffer.from(MASK_W), { density: 720 }).resize(640, 640).greyscale().raw().toBuffer();
const inW = (x, y) => mask[Math.floor(y * 10) * 640 + Math.floor(x * 10)] > 128;

const icons = {
  // A · Bright-line: the Leica M viewfinder's frame-line corners around a condensed W
  brightline: { name: 'Bright-line', note: 'Leica M frame-line corners around a heavy condensed W', svg: () => {
    const c = (x, y, dx, dy) => `<path d="M${x} ${y + dy * 9}V${y}H${x + dx * 9}" fill="none" stroke="${FG}" stroke-width="2.6"/>`;
    return `<rect width="64" height="64" rx="12" fill="${BG}"/>${c(8, 8, 1, 1)}${c(56, 8, -1, 1)}${c(8, 56, 1, -1)}${c(56, 56, -1, -1)}
      ${heavyW(15, 49, 20, 45, 6.4, FG, 'bl')}`; } },

  // B · Double exposure: two Vs on one frame; where they overlap the light adds up
  double: { name: 'Double exposure', note: 'two Vs exposed on one frame, brighter where they cross', svg: () =>
    `<rect width="64" height="64" rx="12" fill="${BG}"/>
     <g fill="none" stroke-width="6.5" stroke-linejoin="miter" stroke-miterlimit="10">
       <clipPath id="dx"><rect x="0" y="13" width="64" height="64"/></clipPath>
       <g clip-path="url(#dx)">
         <polyline points="5,5 20,51 37,5" stroke="${FG}" stroke-opacity=".6"/>
         <polyline points="27,5 44,51 59,5" stroke="${FG}" stroke-opacity=".6"/>
       </g>
     </g>` },

  // C · Silver: the W built from grains, like every photo on the homepage
  silver: { name: 'Silver', note: 'the W developed out of silver grain, like the homepage', svg: () => {
    // grain only inside the W: test each grain's centre against a raster mask of the heavy W
    seed = 7; let dots = '';
    for (let i = 0; i < 6000; i++) {
      const x = 8 + rnd() * 48, y = 10 + rnd() * 46;
      if (!inW(x, y)) continue;
      const r = (.3 + rnd() * .3).toFixed(2), o = (.55 + rnd() * .45).toFixed(2);   // silver: grains vary in size and density
      dots += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r}" fill-opacity="${o}"/>`;
    }
    return `<rect width="64" height="64" rx="12" fill="${BG}"/><g fill="${FG}">${dots}</g>`; } },

  // alternates
  negative: { name: 'Negative', note: 'the W as it sits on a colour negative: dark on orange mask', svg: () =>
    `<rect width="64" height="64" rx="12" fill="#c8682f"/>${heavyW(10, 54, 15, 50, 8, '#170e08', 'ng')}` },
  strip: { name: 'Film strip', note: 'a W frame between sprocket holes', svg: () => {
    let h = ''; for (let i = 0; i < 5; i++) { const x = 6 + i * 11.5; h += `<rect x="${x}" y="5" width="6" height="6" rx="1.3"/><rect x="${x}" y="53" width="6" height="6" rx="1.3"/>`; }
    return `<rect width="64" height="64" rx="12" fill="${BG}"/><g fill="${FG}" fill-opacity=".75">${h}</g>${heavyW(14, 50, 19, 44, 5.6, FG, 'st')}`; } },
  didone: { name: 'Hairline', note: 'fashion-magazine W: thick down, hairline up, fine serifs', svg: () => {
    const t = 14, B = 51, S = 7.4, H = 1.15;              // top, baseline, thick and hairline widths
    const X = [8.5, 21.5, 32, 42.5, 55.5];                // top-left, foot, middle apex, foot, top-right
    const thick = (x0, x1) => `<polygon points="${x0 - S / 2},${t} ${x0 + S / 2},${t} ${x1 + .5},${B} ${x1 - .5},${B}"/>`;
    const hair = (x0, x1) => `<polygon points="${x0 - .3},${B} ${x0 + H - .3},${B} ${x1 + H / 2},${t} ${x1 - H / 2},${t}"/>`;
    const serif = (x, l, r) => `<rect x="${x - l}" y="${t - .1}" width="${l + r}" height="1.1"/>`;
    return `<rect width="64" height="64" rx="12" fill="${BG}"/><g fill="${FG}">
      ${thick(X[0], X[1])}${hair(X[1], X[2])}${thick(X[2], X[3])}${hair(X[3], X[4])}
      ${serif(X[0], 6, 5.5)}${serif(X[2], 5, 5.5)}${serif(X[4], 3.4, 3.4)}</g>`; } },
};

const wrap = body => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`;
for (const [k, v] of Object.entries(icons)) fs.writeFileSync(path.join(dir, `${k}.svg`), wrap(v.svg()) + '\n');

// sheet: one row per icon. Each icon is rasterised at its real size, then placed (so 16px is really 16px).
const keys = ['brightline', 'silver', 'didone', 'double', 'negative', 'strip'], ROW = 230, W = 1240, H = 90 + ROW * keys.length;
const png = async (k, s) => sharp(Buffer.from(wrap(icons[k].svg())), { density: 72 * s / 64 * 4 }).resize(s, s).png().toBuffer();
const tab = (x, y, dark) => `<g transform="translate(${x},${y})"><rect width="230" height="40" rx="10" fill="${dark ? '#35363a' : '#ffffff'}"/>
  <text x="40" y="25" font-family="Arial, sans-serif" font-size="14" fill="${dark ? '#e8eaed' : '#202124'}">WEN</text>
  <text x="208" y="25" font-family="Arial, sans-serif" font-size="14" fill="${dark ? '#9aa0a6' : '#5f6368'}">×</text></g>`;
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#d9d6cf"/>
  <rect x="640" y="0" width="${W - 640}" height="${H}" fill="#1f2023"/>
  <text x="30" y="52" font-family="Arial" font-size="22" font-weight="700" fill="#111">WEN favicon: A–C directions, D–F alternates</text>`;
const comps = [];
for (const [i, k] of keys.entries()) {
  const y = 90 + i * ROW;
  svg += `<text x="230" y="${y + 30}" font-family="Arial" font-size="20" font-weight="700" fill="#111">${String.fromCharCode(65 + i)} · ${icons[k].name}</text>
    <text x="230" y="${y + 56}" font-family="Arial" font-size="14" fill="#333">${icons[k].note}</text>
    ${tab(230, y + 80, false)}${tab(680, y + 80, true)}
    <text x="230" y="${y + 160}" font-family="Arial" font-size="12" fill="#555">32px                16px</text>`;
  comps.push({ input: await png(k, 180), left: 30, top: y });
  comps.push({ input: await png(k, 16), left: 230 + 14, top: y + 80 + 12 });
  comps.push({ input: await png(k, 16), left: 680 + 14, top: y + 80 + 12 });
  comps.push({ input: await png(k, 32), left: 230, top: y + 170 });
  comps.push({ input: await png(k, 16), left: 300, top: y + 178 });
  comps.push({ input: await png(k, 32), left: 940, top: y + 30 });
  comps.push({ input: await png(k, 180), left: 1020, top: y + 10 });
}
svg += '</svg>';
await sharp(Buffer.from(svg)).composite(comps).png().toFile(path.join(dir, 'sheet.png'));
console.log('wrote', keys.map(k => k + '.svg').join(' '), 'and sheet.png');

// the chosen icon (B · Silver) → the site's icons/. 32px for browser tabs, 180px full-bleed for iOS
// (it rounds the corners itself), 512px for everything else that uses icons/wenlanbo.png.
const chosen = wrap(icons.silver.svg()), bleed = chosen.replace('rx="12" ', '');
const icon = (svg, s, file) => sharp(Buffer.from(svg), { density: 72 * s / 64 * 4 }).resize(s, s).png({ compressionLevel: 9 }).toFile(path.join(dir, '..', '..', 'icons', file));
await icon(chosen, 32, 'wenlanbo-32.png');
await icon(bleed, 180, 'wenlanbo-180.png');
await icon(chosen, 512, 'wenlanbo.png');
console.log('wrote icons/wenlanbo-32.png, wenlanbo-180.png, wenlanbo.png');
