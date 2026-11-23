// Direction boards: two real keyframes per direction + palette + one line.
import sharp from 'sharp';
import { W, H, renderDevelop, renderLightTable, renderProjector, titleCard } from './lib.mjs';
const out = process.argv[2];
const png = async s => (await s).png().toBuffer();
const kf = async s => sharp(await png(s)).resize(900, 506).png().toBuffer();
async function board(name, title, line, ref, a, b, pal) {
  const sw = pal.map((c, i) => `<rect x="${80 + i * 120}" y="760" width="110" height="46" fill="${c}" stroke="#444"/><text x="${80 + i * 120}" y="830" font-family="Martian Mono" font-size="15" fill="#999">${c}</text>`).join('');
  const svg = `<svg width="${W}" height="${H}"><rect width="100%" height="100%" fill="#0e0e0d"/>
  <text x="80" y="110" font-family="Big Shoulders Display" font-weight="900" font-size="72" fill="#ebe8e1">${title}</text>
  <text x="80" y="900" font-family="Martian Mono" font-size="24" fill="#ebe8e1">${line}</text>
  <text x="80" y="950" font-family="Martian Mono" font-size="18" fill="#8a877f">${ref}</text>${sw}</svg>`;
  await sharp(Buffer.from(svg)).composite([{ input: await kf(a), left: 80, top: 190 }, { input: await kf(b), left: 940, top: 190 }]).jpeg({ quality: 88 }).toFile(`${out}/board-${name}.jpg`);
}
await board('A', 'A · Develop', 'Each frame drifts in as loose silver grains and settles into the print.',
  'The site\'s own language, in motion. Reference: the Silver homepage, slowed to breathing pace.',
  renderDevelop('000005600008', .78), renderDevelop('000040360031', 1, .9),
  ['#0a0a09', '#ebe8e1', '#8a877f', '#3a3936']);
await board('B', 'B · Light table', 'Negatives on a strip, a loupe passes over them, the camera pushes in and the negative turns positive.',
  'Reference: Magnum contact sheets; the darkroom ritual of choosing a frame with a loupe.',
  renderLightTable(['000040360016', '000040360017', '000040360019', '000040360023'], 1, 0, { id: '000040360019', x: 1240, y: 520, r: 190 }),
  renderLightTable(['000040360016', '000040360017', '000040360019', '000040360023'], 2, .95, null),
  ['#fdfcf8', '#1b1916', '#d9a441', '#0a0a09']);
await board('C', 'C · Projector', 'Hard cuts on the beat through a projector gate: flicker, weave, dust.',
  'Fast and physical, a reel in the old sense. Reference: 16mm projection, music-video cutting.',
  titleCard('WEN', 'BLACK &amp; WHITE FILM'), renderProjector('000055950005', 1.3, 3),
  ['#050505', '#ebe8e1', '#5a5a58', '#ffffff']);
console.log('boards done');
