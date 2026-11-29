// End card: text from argv (default "WEN"; v8 used "@wenlanbo") in Martian Mono (the site's label font), white on black, 1920×1080 → redesign/reel/title.png
import sharp from 'sharp';
import path from 'path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const text = process.argv[2] || 'WEN', big = text.length <= 4;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
  <rect width="100%" height="100%" fill="#000"/>
  <text x="${960 + (big ? 15 : 3.5)}" y="540" dominant-baseline="middle" text-anchor="middle" fill="#eeeeee"
    font-family="Martian Mono" font-weight="300" font-size="${big ? 72 : 58}" letter-spacing="${big ? 30 : 7}">${text}</text>
</svg>`;
await sharp(Buffer.from(svg)).greyscale().png().toFile(path.join(ROOT, 'redesign/reel/title.png'));
console.log('wrote redesign/reel/title.png');
