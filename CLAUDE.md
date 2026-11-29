# Photo gallery (Wenlanbo)

Personal photography portfolio: people, dogs, New York; part film, mostly Leica M11-P digital. Contact on the site: w@enlan.bo. The site's name is **WEN** (the user asked for "WEN" everywhere instead of "Wenlanbo"). Icon filenames and the R2 bucket keep `wenlanbo`.

## Layout
- `index.html` + `silver/silver.js` + `silver/silver.css`: the homepage ("Silver"). It's a single canvas where each photo is drawn from grains (silver for black & white, dye-coloured for colour). Hold or press F to reveal the real print, I opens the index, and the ISO 100/400/3200 switch sets grain size. Deep links look like `/#<photo id>`. Plain JS, no build step, no framework.
- `classic.html`, `script.js`, `styles.css`: the old grid gallery, served at `/classic`. Leave it working.
- `server.js`: Express server for local dev (`npm start`, port 3000) and Vercel. `/api/photos` lists Vercel Blob uploads (folder `photo-gallery`) or falls back to a hard-coded list.
- `frame*.html`, `api/frame*.js`, `MiniKitApp.jsx`, `farcaster.json`, `.well-known/`: Farcaster frame / Base mini-app. Unrelated to the homepage.
- `images/`: the original photos (3–34 MB each, about 2.9 GB). Git-ignored since 2026-11-22 (older commits still contain the first 123). They live on the user's computer (source folder `D:\Film website`) and on R2. Excluded from Vercel deploys by `.vercelignore`. On a fresh clone `images/` is empty. `npm run photos` needs it, so copy the originals back first.
- `photos/`: generated, committed web copies. `l/` is 1600px, `s/` is 480px. `photos.json` is the manifest the site reads.
- 3D view (added 2026-11-29): `photos/d/<id>.png` are depth maps (800px, white = near) and `photos/d/depth.json` lists the ids that have one. `scripts/make-depth.py` makes them from `photos/l/` with Apple's SHARP model, cloned at `~/personal/ml-sharp`; it needs that repo's `.venv` and the CUDA 12.8 toolkit (see the script header for the command; about 11 s a photo on the RTX 4060 Ti). `silver/depth.js` is the WebGL viewer: the **3D** button next to Original, or the D key. Drag to look around; on phones, tilt (iOS asks for motion access on the first tap). Photos missing from `depth.json` just have no 3D button. If the depth-map look isn't good enough, the user's fallback plan is real compressed Gaussian splats (about 5–8 MB per photo, hosted on R2).
- `photos/groups.json`: hand-edited chapter per original file (people, dogs, city, night, still). A value can also be an object, `{chapter, source, film}`, to override metadata.
- `scripts/build-photos.mjs` (`npm run photos`): rebuilds `photos/` from `images/` (needs the sharp and exifr devDependencies). With `ORIGINALS_URL` set in `.env`, it adds `original`, `ow`, `oh` and `mb` per photo.
- `scripts/upload-originals.mjs` (`npm run originals`): uploads originals to Cloudflare R2 bucket `wenlanbo-originals` via the wrangler CLI (user's `npx wrangler@4 login`; S3 keys optional). Public URL: `https://pub-367905ef1bbf44d3a8e8c2c783a59d26.r2.dev/` (in `.env` as `ORIGINALS_URL`). `scripts/originals-uploaded.json` records what's uploaded. Originals are served from R2, never from Vercel (too big: Blob Hobby has 1 GB storage and 10 GB transfer a month). The site's Original button / O key opens a zoomable full-resolution viewer; it's hidden when the manifest has no `original` links.
- `redesign/`: design history.
  - `design-demos/sketchbook.html` links every sketch: round 1 is `r1-*`, round 2 is `r2-*`.
  - `direction-approved.md` records the chosen direction.
  - The polish logs and `directions-round-*.md` hold notes from each round.
  - This is reference material, not served by the site.

## Adding photos
Full routine (the user may send a Windows folder path; read it from WSL as `/mnt/c/...`):
1. Copy the JPGs into `images/`. Ask before overwriting a file with the same name, and ask whether old photos should go when re-uploading the whole gallery. HEIC/RAW/PNG/BMP aren't handled by the scripts; convert to JPG first (sharp reads PNG; BMP needs a small decoder, as sharp can't read it).
2. `npm run originals` uploads new or changed originals to R2 (digital first, then film).
3. `npm run photos` makes web copies and the manifest. It only links originals recorded in `scripts/originals-uploaded.json`, so it never links a missing file.
   Then run `scripts/make-depth.py` (no arguments; it only does photos without a depth map) so new photos get the 3D view.
4. Sort new photos into chapters by looking at them, confirm with the user, and re-run `npm run photos`.

Put the JPGs in `images/` and run `npm run photos`. Read its output: new files without a chapter default to people, and unidentified sources are listed. Assign chapters in `groups.json`, then re-run. When asked to sort photos, look at them (make a contact sheet with sharp) rather than guessing from filenames.

The homepage shows only what is in `photos.json`. The "Recently added" section, which pulled Blob uploads from `/api/photos`, was removed at the user's request (2026-11-22).

## Captions: real metadata only
- Never invent captions, places, people's names, film stocks or dates.
- Film photos (`roll` set in the manifest) are titled just **Film**, by the user's request; the second line is the medium (e.g. "35mm colour negative").
- Digital photos are titled with the camera name.
- Film is detected from the scanner make in EXIF (Noritsu etc.) or the known filename patterns (`8419xxxx`, `8420xxxx`, `kodak_400_bw…`).
- The "Kodak 400 B&W" label comes from a filename, not verified metadata.
- The 5 Instax prints are iPhone snapshots, marked in `groups.json`. Other iPhone photos are just iPhone.
- The About statement ("WEN photographs people, dogs and the city, mostly close and candid") is placeholder copy the user hasn't rewritten.
- The user removed the stats lede on the opening screen and trimmed the About facts to Frames / Film ("N, on 35mm colour and monochrome") / Digital. Don't add counts like Instax or black & white back.

## Gotchas
- `npm run photos` deletes web copies whose original isn't in `images/`. On 2026-11-29 `images/` held only 150 of the 273 originals, so copy them all back before running it.
- `vercel.json` uses an explicit `builds` list. Any new static file or folder must be added there or it won't deploy (already listed: `silver/**`, `photos/**`, `classic.html`).
- The canvas reads pixels (`getImageData`), so pages must be opened over http, not `file://`, or the canvas is tainted. When it can't read pixels it falls back to showing the real photo.
- Performance: grain count scales with screen size (up to about 46k at ISO 400) and drops automatically if frames run slow. Drawing stops once the picture settles. Keep that idle path when editing the render loop.
- The print reveal (`#fix`) must not show a stale image. It waits for the new image's `onload`, and full-size prints are preloaded per frame.
- Don't commit a `photos.json` built with a local `ORIGINALS_URL` (e.g. `images/`). `images/` isn't deployed, so those links 404 in production.
- This machine is WSL with broken IPv6. Wrangler then fails with "fetch failed", so the upload script forces IPv4 via `NODE_OPTIONS` and retries each file 3 times. If wrangler says the auth token expired, the user runs `! npx wrangler@4 login` (needs a browser).
- enlan.bo's DNS is at OnlyDomains, not Cloudflare. That's why originals use the r2.dev address. A custom domain (e.g. `photos.enlan.bo`) needs the DNS moved to Cloudflare first. Then change `ORIGINALS_URL` and run `npm run photos`.
- Filenames can contain spaces ("Feb 17-4"); URLs go through `encodeURIComponent`.

## Working conventions
- Visual design work uses the project skill `.claude/skills/huashu-design` (three directions before building, then polish rounds with screenshots). The user prefers bold, creative concepts drawn from the film medium over standard portfolio layouts.
- Check visual changes with screenshots at 1440×900 and 390×844, over http. Expect a 404 for `/api/photos` when testing without the server.
- Commit only when asked. The user works on `main`; branch first.

## Status (2026-11-22)
- Done:
  - Silver homepage built.
  - The classic gallery kept at `/classic`.
  - The photo pipeline set up.
  - 273 photos (177 film), all with originals on R2 and linked in `photos.json`.
  - 2026-11-22: added 150 film scans from `D:\Film website`. PNG/BMP files were converted to JPG; `bg.m4a` was left for later (the user may want background audio).
  - Work committed on the branch `silver-redesign`.
- Open questions for the user:
  - Their own About statement.
  - Confirm the Kodak film stock.
  - Whether to purge `images/` from git history to shrink the repo (destructive, needs a force-push).
  - Whether to move enlan.bo's DNS to Cloudflare for `photos.enlan.bo`.
- Next: possibly background audio (`bg.m4a`), and the open questions above.
