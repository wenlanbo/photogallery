// Upload the 3D scenes in splats/ (made by scripts/make-splats.py) to Cloudflare R2, then write
// photos/splats.json, the list the site reads. Only uploaded scenes are listed, so the site
// never links a missing file.
// Usage: npm run splats            (uploads new or changed scenes, then writes the list)
//        npm run splats -- --dry   (show what would upload)
//        npm run splats -- --all   (upload everything again)
//        npm run splats -- --local (no upload: list every local scene from splats/, for trying the
//                                   site with npm start. Don't commit that photos/splats.json.)
// Uses the Cloudflare CLI login (`npx wrangler@4 login`), like npm run originals.
// Scenes go to <bucket>/3d/<id>.sog and are served from SPLATS_URL, or ORIGINALS_URL + "3d/".
// The bucket needs a CORS rule that lets the site fetch them (see README → 3D view).
import 'dotenv/config';
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SRC = path.join(root, 'splats');
const LOG = path.join(root, 'scripts', 'splats-uploaded.json');
const LIST = path.join(root, 'photos', 'splats.json');
const BUCKET = process.env.R2_BUCKET || 'wenlanbo-originals';
const dry = process.argv.includes('--dry'), all = process.argv.includes('--all'), local = process.argv.includes('--local');
const CACHE = 'public, max-age=86400';
// prefer IPv4: on networks with broken IPv6 (e.g. WSL) wrangler's requests otherwise fail with "fetch failed"
const WENV = { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --dns-result-order=ipv4first --no-network-family-autoselection`.trim() };
const mb = n => +(n / 1048576).toFixed(1);

const base = local ? 'splats/'
  : process.env.SPLATS_URL ? process.env.SPLATS_URL.replace(/\/?$/, '/')
  : process.env.ORIGINALS_URL ? process.env.ORIGINALS_URL.replace(/\/?$/, '/') + '3d/' : null;
if (!base) { console.error('Set SPLATS_URL or ORIGINALS_URL in .env (where the bucket is served from).'); process.exit(1); }

const ids = fs.existsSync(SRC) ? fs.readdirSync(SRC).filter(f => f.endsWith('.sog')).map(f => f.slice(0, -4)).sort() : [];
const inSite = new Set(JSON.parse(fs.readFileSync(path.join(root, 'photos', 'photos.json'), 'utf8')).map(p => p.id));
const done = fs.existsSync(LOG) ? JSON.parse(fs.readFileSync(LOG, 'utf8')) : {};
const save = () => fs.writeFileSync(LOG, JSON.stringify(done, null, 1) + '\n');
let up = 0, same = 0, bytes = 0; const failed = [];

if (!local) for (const id of ids) {
  const file = path.join(SRC, id + '.sog'), size = fs.statSync(file).size;
  if (!all && done[id] === size) { same++; continue; }
  console.log(`${dry ? 'would upload' : 'uploading'} ${id}.sog (${mb(size)} MB)`);
  if (dry) { up++; bytes += size; continue; }
  let r;
  for (let attempt = 1; attempt <= 4; attempt++) {   // retry network drops, waiting 5, 15, 45 s
    r = spawnSync('npx', ['--yes', 'wrangler@4', 'r2', 'object', 'put', `${BUCKET}/3d/${id}.sog`,
      '--file', file, '--content-type', 'application/octet-stream', '--cache-control', CACHE, '--remote'],
      { cwd: root, encoding: 'utf8', env: WENV });
    if (r.status === 0) break;
    if (/not logged in|wrangler login/i.test(r.stderr + r.stdout) && !/fetch failed/i.test(r.stderr + r.stdout)) {
      console.error('Not logged in to Cloudflare. Run `npx wrangler@4 login`, then run this again.');
      process.exit(1);
    }
    if (attempt < 4) { console.log(`  network error, retrying (${attempt}/3)…`); spawnSync('sleep', [String(5 * 3 ** (attempt - 1))]); }
  }
  if (r.status !== 0) { failed.push(id); console.error(`  failed: ${(r.stderr || r.stdout).trim().split('\n').slice(-3).join(' ')}`); continue; }
  done[id] = size; save(); up++; bytes += size;
}

// the list the site reads: scenes that are uploaded (or local, with --local) and whose photo is on the site
const photos = {};
for (const id of ids) {
  if (!inSite.has(id)) continue;
  const size = fs.statSync(path.join(SRC, id + '.sog')).size;
  if (!local && done[id] !== size) continue;
  const meta = JSON.parse(fs.readFileSync(path.join(SRC, id + '.json'), 'utf8'));
  photos[id] = { fov: meta.fov, z: meta.z, mb: mb(size) };
}
if (!dry) fs.writeFileSync(LIST, JSON.stringify({ base, photos }).replace(/\},"/g, '},\n"') + '\n');

console.log(`\n${local ? 'Listed local scenes' : `${dry ? 'Would upload' : 'Uploaded'} ${up} (${mb(bytes)} MB), ${same} already there`} · ${Object.keys(photos).length} of ${inSite.size} photos have 3D${dry ? '' : ' → photos/splats.json'}`);
if (local) console.log('photos/splats.json now points at local files: run npm run splats (without --local) before committing.');
if (failed.length) { console.log(`Failed (${failed.length}): ${failed.join(' ')}. Run again to retry.`); process.exit(1); }
