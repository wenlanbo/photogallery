// Upload the full-size originals in images/ to Cloudflare R2.
// Usage: npm run originals            (uploads new or changed files only)
//        npm run originals -- --dry   (show what would upload)
//        npm run originals -- --all   (upload everything again)
//
// Two ways to authenticate:
//  - Cloudflare CLI (default): run `npx wrangler login` once. Needs R2_BUCKET in .env (default wenlanbo-originals).
//    Uploaded files are remembered in scripts/originals-uploaded.json (name → size), so re-runs skip them.
//  - S3 API keys: set R2_ACCOUNT_ID (or S3_ENDPOINT), R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY. Checks the bucket itself.
// Then set ORIGINALS_URL to the bucket's public address and run npm run photos.
import 'dotenv/config';
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SRC = path.join(root, 'images');
const LOG = path.join(root, 'scripts', 'originals-uploaded.json');
const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, S3_ENDPOINT } = process.env;
const BUCKET = process.env.R2_BUCKET || 'wenlanbo-originals';
const dry = process.argv.includes('--dry'), all = process.argv.includes('--all');
const useS3 = R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && (R2_ACCOUNT_ID || S3_ENDPOINT);
const CACHE = 'public, max-age=86400';
// prefer IPv4: on networks with broken IPv6 (e.g. WSL) wrangler's requests otherwise fail with "fetch failed"
const WENV = { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --dns-result-order=ipv4first --no-network-family-autoselection`.trim() };

// digital photos first, then film scans (film = has a roll in photos.json)
let film = new Set();
try { film = new Set(JSON.parse(fs.readFileSync(path.join(root, 'photos', 'photos.json'), 'utf8')).filter(p => p.roll).map(p => p.id)); } catch {}
const isFilm = f => film.has(f.replace(/\.[^.]+$/, ''));
const files = fs.readdirSync(SRC).filter(f => /\.jpe?g$/i.test(f)).sort((a, b) => isFilm(a) - isFilm(b) || a.localeCompare(b));
let up = 0, same = 0, bytes = 0, failed = [];
const mb = n => (n / 1048576).toFixed(1) + ' MB';

if (useS3) {
  const { S3Client, PutObjectCommand, HeadObjectCommand } = await import('@aws-sdk/client-s3');
  const s3 = new S3Client({
    region: 'auto',
    endpoint: S3_ENDPOINT || `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY }
  });
  for (const f of files) {
    const size = fs.statSync(path.join(SRC, f)).size;
    if (!all) try {
      const h = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: f }));
      if (h.ContentLength === size) { same++; continue; }
    } catch (e) { if (e.$metadata?.httpStatusCode !== 404 && e.name !== 'NotFound') throw e; }
    console.log(`${dry ? 'would upload' : 'uploading'} ${f} (${mb(size)})`);
    if (!dry) await s3.send(new PutObjectCommand({
      Bucket: BUCKET, Key: f, Body: fs.createReadStream(path.join(SRC, f)), ContentLength: size,
      ContentType: 'image/jpeg', CacheControl: CACHE
    }));
    up++; bytes += size;
  }
} else {
  // Cloudflare CLI, using your `wrangler login`
  const done = fs.existsSync(LOG) ? JSON.parse(fs.readFileSync(LOG, 'utf8')) : {};
  const save = () => fs.writeFileSync(LOG, JSON.stringify(done, null, 1) + '\n');
  for (const f of files) {
    const size = fs.statSync(path.join(SRC, f)).size;
    if (!all && done[f] === size) { same++; continue; }
    console.log(`${dry ? 'would upload' : 'uploading'} ${f} (${mb(size)})`);
    if (!dry) {
      let r;
      for (let attempt = 1; attempt <= 4; attempt++) {   // retry network drops, waiting 5, 15, 45 s
        r = spawnSync('npx', ['--yes', 'wrangler@4', 'r2', 'object', 'put', `${BUCKET}/${f}`,
          '--file', path.join(SRC, f), '--content-type', 'image/jpeg', '--cache-control', CACHE, '--remote'],
          { cwd: root, encoding: 'utf8', env: WENV });
        if (r.status === 0) break;
        if (/not logged in|wrangler login/i.test(r.stderr + r.stdout) && !/fetch failed/i.test(r.stderr + r.stdout)) {
          console.error('Not logged in to Cloudflare. Run `npx wrangler@4 login` (or put R2 API keys in .env), then run this again.');
          process.exit(1);
        }
        if (attempt < 4) { console.log(`  network error, retrying (${attempt}/3)…`); spawnSync('sleep', [String(5 * 3 ** (attempt - 1))]); }
      }
      if (r.status !== 0) { failed.push(f); console.error(`  failed: ${(r.stderr || r.stdout).trim().split('\n').slice(-3).join(' ')}`); continue; }
      done[f] = size; save();
    }
    up++; bytes += size;
  }
  // forget files that are no longer in images/ (they stay in the bucket; delete them in the dashboard if wanted)
  for (const k of Object.keys(done)) if (!files.includes(k)) { delete done[k]; if (!dry) save(); }
}

console.log(`\n${dry ? 'Would upload' : 'Uploaded'} ${up} (${(bytes / 1073741824).toFixed(2)} GB) to ${BUCKET}, ${same} already there.`);
if (failed.length) console.log(`Failed (${failed.length}), run again to retry:\n  ${failed.join('\n  ')}`);
if (!process.env.ORIGINALS_URL) console.log('Next: set ORIGINALS_URL in .env to the bucket\'s public address, then run npm run photos.');
