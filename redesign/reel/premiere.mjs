// Export the reel's edit as a Premiere Pro project (Final Cut Pro 7 XML, which Premiere imports via File → Import).
// Usage: node redesign/reel/premiere.mjs <audio> <out dir> <out dir as a Windows path, e.g. "C:\Users\me\Downloads\WEN reel premiere">
// Writes <out dir>/WEN-bw-reel.xml, <out dir>/photos/NN <id>.jpg (greyscale, same look as the MP4) and <out dir>/bg.m4a.
// The sequence has: every photo cut at the same frame as the MP4, shown whole (fit inside the frame, never cropped),
// fades in and out, the music, and a marker on every cut, saying why it cuts there (plus bar lines).
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { B, W, H, FPS, DUR, shots, src, MARKS, prep } from './edit.mjs';

const [, , AUDIO, OUT, WIN] = process.argv;
if (!WIN) { console.error('usage: node premiere.mjs <audio> <out dir> <windows path of out dir>'); process.exit(1); }
fs.mkdirSync(path.join(OUT, 'photos'), { recursive: true });
const url = rel => 'file://localhost/' + (WIN.replace(/\\/g, '/').replace(/\/$/, '') + '/' + rel).split('/').map((s, i) => i === 0 ? s : encodeURIComponent(s)).join('/');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fr = t => Math.round(t * FPS);
const rate = `<rate><timebase>${FPS}</timebase><ntsc>FALSE</ntsc></rate>`;
const TOTAL = fr(DUR);

// photos: greyscale, long side up to 3840 so there's room to reframe
const used = [...new Set(shots.filter(s => s.id).map(s => s.id))];
const info = {};
for (const [i, id] of used.entries()) {
  const name = `${String(i + 1).padStart(2, '0')} ${id}.jpg`;
  const im = await prep(id, 3840);   // same levels as the MP4 (grain isn't baked in: add Noise in Premiere if wanted)
  const o = await sharp(im.data, { raw: { width: im.w, height: im.h, channels: im.c } }).jpeg({ quality: 92 }).toFile(path.join(OUT, 'photos', name));
  info[id] = { name, w: o.width, h: o.height, fid: `photo-${i + 1}` };
  process.stdout.write('.');
}
fs.copyFileSync(AUDIO, path.join(OUT, 'bg.m4a'));

const scaleOf = ({ w, h }) => {
  const base = Math.min(W / w, H / h);   // whole photo, never cropped (same as the MP4)
  return +(base * 100).toFixed(3);
};
const seen = new Set();
const fileEl = id => {
  const p = info[id];
  if (seen.has(id)) return `<file id="${p.fid}"/>`;
  seen.add(id);
  return `<file id="${p.fid}"><name>${esc(p.name)}</name><pathurl>${url('photos/' + p.name)}</pathurl>${rate}<duration>${TOTAL}</duration>
          <media><video><samplecharacteristics><width>${p.w}</width><height>${p.h}</height></samplecharacteristics></video></media></file>`;
};
const dissolve = (start, end, align) => `<transitionitem>${rate}<start>${start}</start><end>${end}</end><alignment>${align}</alignment>
        <effect><name>Cross Dissolve</name><effectid>Cross Dissolve</effectid><effectcategory>Dissolve</effectcategory><effecttype>transition</effecttype><mediatype>video</mediatype>
        <wipecode>0</wipecode><wipeaccuracy>100</wipeaccuracy><startratio>0</startratio><endratio>1</endratio><reverse>FALSE</reverse></effect></transitionitem>`;

const vis = shots.filter(s => s.id);
const items = [];
vis.forEach((s, i) => {
  const start = fr(s.start), end = fr(s.end), p = info[s.id];
  if (i === 0) items.push(dissolve(0, fr(1.2), 'start-black'));
  items.push(`<clipitem id="clip-${i + 1}"><name>${esc(p.name)}</name><enabled>TRUE</enabled><duration>${end - start}</duration>${rate}
        <start>${start}</start><end>${end}</end><in>0</in><out>${end - start}</out>
        ${fileEl(s.id)}
        <filter><effect><name>Basic Motion</name><effectid>basic</effectid><effectcategory>motion</effectcategory><effecttype>motion</effecttype><mediatype>video</mediatype>
          <parameter authoringApp="PremierePro"><parameterid>scale</parameterid><name>Scale</name><valuemin>0</valuemin><valuemax>10000</valuemax><value>${scaleOf(p)}</value></parameter></effect></filter>
      </clipitem>`);
  if (i === vis.length - 1) items.push(dissolve(end - fr(3.5), end, 'end-black'));
});

const audioClip = ch => `<clipitem id="audio-${ch}"><name>bg.m4a</name><enabled>TRUE</enabled><duration>${TOTAL}</duration>${rate}
        <start>0</start><end>${TOTAL}</end><in>0</in><out>${TOTAL}</out>
        ${ch === 1 ? `<file id="audio"><name>bg.m4a</name><pathurl>${url('bg.m4a')}</pathurl>${rate}<duration>${TOTAL}</duration>
          <media><audio><samplecharacteristics><depth>16</depth><samplerate>44100</samplerate></samplecharacteristics><channelcount>2</channelcount></audio></media></file>` : '<file id="audio"/>'}
        <sourcetrack><mediatype>audio</mediatype><trackindex>${ch}</trackindex></sourcetrack>
        <link><linkclipref>audio-1</linkclipref><mediatype>audio</mediatype><trackindex>1</trackindex><clipindex>1</clipindex></link>
        <link><linkclipref>audio-2</linkclipref><mediatype>audio</mediatype><trackindex>2</trackindex><clipindex>1</clipindex></link>
      </clipitem>`;

// markers: a CUT marker wherever the edit cuts (pattern restarts, or a big volume peak), plus bar lines for reference
const markers = MARKS.map(m => `<marker><name>CUT</name><comment>${esc(m.why)}</comment><in>${fr(m.t)}</in><out>-1</out></marker>`);
for (let n = 0; ; n += 4) {
  const t = n * B.period + B.beats[0];
  if (t >= DUR) break;
  markers.push(`<marker><name>bar ${n / 4 + 1}</name><comment></comment><in>${fr(t)}</in><out>-1</out></marker>`);
}

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="4">
<sequence id="sequence-1">
  <name>WEN black and white reel</name><duration>${TOTAL}</duration>${rate}
  <timecode>${rate}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>
  <media>
    <video>
      <format><samplecharacteristics>${rate}<width>${W}</width><height>${H}</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance></samplecharacteristics></format>
      <track>
      ${items.join('\n      ')}
      </track>
    </video>
    <audio>
      <numOutputChannels>2</numOutputChannels>
      <format><samplecharacteristics><depth>16</depth><samplerate>44100</samplerate></samplecharacteristics></format>
      <track premiereTrackType="Stereo" currentExplodedTrackIndex="0" totalExplodedTrackCount="2">${audioClip(1)}<outputchannelindex>1</outputchannelindex></track>
      <track premiereTrackType="Stereo" currentExplodedTrackIndex="1" totalExplodedTrackCount="2">${audioClip(2)}<outputchannelindex>2</outputchannelindex></track>
    </audio>
  </media>
  ${markers.join('\n  ')}
</sequence>
</xmeml>
`;
fs.writeFileSync(path.join(OUT, 'WEN-bw-reel.xml'), xml);
console.log(`\n${vis.length} clips, ${used.length} photos, ${markers.length} markers → ${path.join(OUT, 'WEN-bw-reel.xml')}`);
