// pairwise similarity of the reel's photos: tiny greyscale thumbnails, normalised correlation + histogram distance
import sharp from 'sharp'; import fs from 'fs';
const ids = JSON.parse(fs.readFileSync('photos/photos.json', 'utf8')).filter(p => p.roll && p.tone === 'bw').map(p => p.id)
  .filter(id => !/^84(19|20)|^0000206500(22|24|32)$|^000077010017$|^000082220002$|^67050035$/.test(id));
const v = {};
for (const id of ids) {
  const d = await sharp(`photos/s/${id}.jpg`).greyscale().resize(24, 16, { fit: 'fill' }).blur(.6).raw().toBuffer();
  const a = [...d]; const m = a.reduce((x, y) => x + y) / a.length; const s = Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length);
  v[id] = a.map(x => (x - m) / (s || 1));
}
const out = [];
for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
  const a = v[ids[i]], b = v[ids[j]]; let c = 0; for (let k = 0; k < a.length; k++) c += a[k] * b[k];
  out.push([c / a.length, ids[i], ids[j]]);
}
out.sort((a, b) => b[0] - a[0]);
console.log(ids.length, 'photos; most similar pairs:');
for (const [c, a, b] of out.slice(0, 18)) console.log(c.toFixed(2), a.slice(-12), b.slice(-12));
