// Upload the reel videos in reels/ (1080p and 720p MP4s, git-ignored) to Cloudflare R2 at
// <bucket>/reels/<file>. The site reads photos/reels.json, which names the reels and their files.
// Usage: npm run reels          (uploads new or changed files)
//        npm run reels -- --dry (show what would upload)
// Uses the Cloudflare CLI login (`npx wrangler@4 login`), like npm run originals and npm run splats.
// Encoding (from the masters, with any ffmpeg):
//   ffmpeg -i master.mp4 -vf scale=-2:1080 -c:v libx264 -preset slow -crf 21 -maxrate 6M -bufsize 12M \
//     -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart reels/<name>-1080.mp4
//   and the same with scale=-2:720 -crf 23 -maxrate 3M -bufsize 6M for reels/<name>-720.mp4 (phones)
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SRC = path.join(root, 'reels'), LOG = path.join(root, 'scripts', 'reels-uploaded.json');
const BUCKET = process.env.R2_BUCKET || 'wenlanbo-originals', dry = process.argv.includes('--dry');
// prefer IPv4: on networks with broken IPv6 (e.g. WSL) wrangler's requests otherwise fail with "fetch failed"
const WENV = { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --dns-result-order=ipv4first --no-network-family-autoselection`.trim() };
const done = fs.existsSync(LOG) ? JSON.parse(fs.readFileSync(LOG, 'utf8')) : {};
const files = fs.existsSync(SRC) ? fs.readdirSync(SRC).filter(f => f.endsWith('.mp4')).sort() : [];
let failed = 0;
for (const f of files) {
  const size = fs.statSync(path.join(SRC, f)).size;
  if (done[f] === size) { console.log(`${f} already there`); continue; }
  console.log(`${dry ? 'would upload' : 'uploading'} ${f} (${(size / 1048576).toFixed(1)} MB)`);
  if (dry) continue;
  let r;
  for (let attempt = 1; attempt <= 4; attempt++) {
    r = spawnSync('npx', ['--yes', 'wrangler@4', 'r2', 'object', 'put', `${BUCKET}/reels/${f}`, '--file', path.join(SRC, f),
      '--content-type', 'video/mp4', '--cache-control', 'public, max-age=604800', '--remote'], { cwd: root, encoding: 'utf8', env: WENV });
    if (r.status === 0) break;
    if (/not logged in|wrangler login/i.test(r.stderr + r.stdout) && !/fetch failed/i.test(r.stderr + r.stdout)) {
      console.error('Not logged in to Cloudflare. Run `npx wrangler@4 login`, then run this again.'); process.exit(1);
    }
    if (attempt < 4) { console.log(`  network error, retrying (${attempt}/3)…`); spawnSync('sleep', [String(5 * 3 ** (attempt - 1))]); }
  }
  if (r.status !== 0) { failed++; console.error(`  failed: ${(r.stderr || r.stdout).trim().split('\n').slice(-3).join(' ')}`); continue; }
  done[f] = size; fs.writeFileSync(LOG, JSON.stringify(done, null, 1) + '\n');
}
if (failed) { console.log(`${failed} failed. Run again to retry.`); process.exit(1); }
