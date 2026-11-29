// Silver: photographs drawn from loose grains.
// Data: photos/photos.json (built by scripts/build-photos.mjs).
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mob = () => innerWidth <= 760;
  const MONTH = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const CHAPTERS = [['people','People'],['dogs','Dogs'],['city','City'],['night','After dark'],['still','Still life'],['reels','Reels']];
  const NAME = Object.fromEntries(CHAPTERS);
  const ISO = { 100: { density: 1.5, size: 1.0, sw: 260 }, 400: { density: 1, size: 1.35, sw: 210 }, 3200: { density: .42, size: 2.4, sw: 130 } };

  // ---------- captions: real metadata only ----------
  // a reel is drawn from its poster photo
  const src = (p, s = 'l') => p.src || `photos/${s}/${encodeURIComponent(p.poster || p.id)}.jpg`;
  // Reels (photos/reels.json): the last chapter. Each is a frame with a Play button (silver/reel.js).
  let REELS = [], reelBase = '';
  const items = () => ALL.concat(REELS);
  const dur = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  const playReel = it => { hideFix(true); window.reels?.open(it.reel, reelBase); };
  // 3D view: photos with a splat scene (photos/splats.json, written by npm run splats)
  let splatBase = '';
  const has3d = p => p.splat && window.splat3d?.supported;
  const open3d = it => window.splat3d.open({ url: splatBase + encodeURIComponent(it.id) + '.sog', fov: it.splat.fov, z: it.splat.z, aspect: it.w / it.h }, `${title(it)} · 3D`);
  const title = p => p.roll ? 'Film' : (p.source || 'Photograph');
  const when = p => { if (!p.date) return ''; const [y, m, d] = p.date.split('-'); return `${+d} ${MONTH[m - 1]} ${y}`; };
  const how = p => p.roll ? p.source : p.source === 'Instax print' ? 'phone snapshot of the print' : (p.lens || '');
  const line = p => [how(p), when(p), NAME[p.group]].filter(Boolean).join(' · ');

  // ---------- state ----------
  let ALL = [], seq = [], idx = -1, filter = 'all', iso = 400;
  const cv = $('#cv'), cx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, N = 0, live = 0, budget = 1; // budget shrinks on slow devices
  let X, Y, VX, VY, TX, TY, C, buckets = [], palette = [], rect = { x: 0, y: 0, w: 0, h: 0 };
  let panelOpen = false;

  function alloc() {
    dpr = Math.min(devicePixelRatio || 1, 1.5); W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(60000, Math.min(46000, Math.max(9000, W * H * .032)) * ISO[iso].density * budget));
    if (n === N) return;
    const old = { X, Y }, oldN = N; N = n;
    X = new Float32Array(N); Y = new Float32Array(N); VX = new Float32Array(N); VY = new Float32Array(N);
    TX = new Float32Array(N); TY = new Float32Array(N); C = new Uint8Array(N);
    for (let i = 0; i < N; i++) { if (i < oldN) { X[i] = old.X[i]; Y[i] = old.Y[i]; } else { X[i] = Math.random() * W; Y[i] = Math.random() * H; } }
  }

  // The free area for the picture (shrinks to the right when the index is open on desktop)
  function area() {
    const right = mob() ? 0 : 70; // keep clear of the frame scale
    if (panelOpen && !mob()) { const pw = Math.min(760, W * .6); return { x: pw, y: 0, w: W - pw - right, h: H }; }
    return { x: 0, y: 0, w: W, h: H };
  }
  function fit(w, h, wide) {
    const a = area(), m = mob();
    const mw = a.w * (m ? .94 : (panelOpen ? .86 : (wide ? .8 : .62))), mh = H * (m ? .56 : .74);
    const s = Math.min(mw / w, mh / h), rw = w * s, rh = h * s;
    return { x: a.x + (a.w - rw) / 2 - (m || panelOpen ? 0 : W * .02), y: (H - rh) / 2 - (m ? H * .05 : 0), w: rw, h: rh };
  }

  // Sample an image into grain targets. Acceptance ∝ luminance, after auto levels, so low-key frames still read.
  // Returns false if the pixels can't be read (cross-origin without CORS).
  function sample(source, sw, sh, r, colour) {
    const o = document.createElement('canvas'); o.width = sw; o.height = sh;
    const oc = o.getContext('2d', { willReadFrequently: true }); oc.drawImage(source, 0, 0, sw, sh);
    let d; try { d = oc.getImageData(0, 0, sw, sh).data; } catch { return false; }
    const hist = new Uint32Array(256);
    for (let j = 0; j < d.length; j += 4) hist[(.3 * d[j] + .59 * d[j + 1] + .11 * d[j + 2]) | 0]++;
    const tot = d.length / 4; let acc = 0, lo = 0, hi = 255;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc < tot * .03) lo = v; if (acc < tot * .99) hi = v; }
    hi = Math.max(hi, lo + 30);
    palette = []; const key = {}; const boost = 1 / Math.sqrt(budget), aS = Math.min(.95, .6 * boost).toFixed(2), aC = Math.min(.95, .62 * boost).toFixed(2);
    let k = 0, guard = 0;
    while (k < N && guard < N * 40) {
      guard++;
      const px = Math.random() * sw | 0, py = Math.random() * sh | 0, j = (py * sw + px) * 4;
      const R = d[j], G = d[j + 1], B = d[j + 2], L = Math.min(1, Math.max(0, ((.3 * R + .59 * G + .11 * B) - lo) / (hi - lo)));
      if (Math.random() > Math.pow(L, 1.4) * .97 + .006) continue;
      TX[k] = r.x + (px + Math.random()) / sw * r.w; TY[k] = r.y + (py + Math.random()) / sh * r.h;
      let q = 's';
      if (colour) { const l = L * 255, s = 1.25; q = `${Math.min(255, (R - l) * s + l) >> 5},${Math.min(255, (G - l) * s + l) >> 5},${Math.min(255, (B - l) * s + l) >> 5}`; }
      if (!(q in key)) {
        key[q] = palette.length;
        if (q === 's') palette.push(`rgba(236,232,224,${aS})`);
        else { const [a, b, c] = q.split(',').map(v => (Math.max(0, +v) * 32 + 16) | 0); palette.push(`rgba(${Math.max(a, 40)},${Math.max(b, 40)},${Math.max(c, 40)},${aC})`); }
      }
      C[k] = key[q]; k++;
    }
    live = k;
    dust(k);
    return true;
  }
  // leftover grains settle as dust along the bottom edge
  function dust(from) {
    if (!palette.length) palette.push('rgba(236,232,224,.6)');
    for (let k = from; k < N; k++) { TX[k] = Math.random() * W; TY[k] = H + 10 + Math.random() * 60; C[k] = 0; }
    for (let i = N - 1; i > 0; i--) {
      const j = Math.random() * (i + 1) | 0;
      let t = TX[i]; TX[i] = TX[j]; TX[j] = t; t = TY[i]; TY[i] = TY[j]; TY[j] = t; const c = C[i]; C[i] = C[j]; C[j] = c;
    }
    buckets = palette.map(() => []); for (let i = 0; i < N; i++) buckets[C[i]].push(i);
    if (reduced) for (let i = 0; i < N; i++) { X[i] = TX[i]; Y[i] = TY[i]; VX[i] = VY[i] = 0; }
    wake();
  }
  function words(lines, size) {
    const t = document.createElement('canvas'); const fs = 200;
    const tc = t.getContext('2d'); tc.font = `900 ${fs}px "Big Shoulders Display"`;
    const tw = Math.max(...lines.map(l => tc.measureText(l).width));
    t.width = Math.ceil(tw + fs * .3); t.height = Math.ceil(fs * .92 * lines.length + fs * .2);
    tc.fillStyle = '#000'; tc.fillRect(0, 0, t.width, t.height); tc.fillStyle = '#fff'; tc.font = `900 ${fs}px "Big Shoulders Display"`;
    tc.textBaseline = 'middle'; tc.textAlign = 'center';
    lines.forEach((l, i) => tc.fillText(l, t.width / 2, fs * .1 + fs * .92 * (i + .5)));
    const a = area(); const sc = Math.min(a.w * size / t.width, H * (mob() ? .42 : .5) / t.height);
    const w = t.width * sc, h = t.height * sc;
    rect = { x: a.x + (a.w - w) / 2, y: (H - h) / 2 - H * .05, w, h };
    const sw = Math.min(t.width, 560);
    sample(t, sw, Math.round(sw * t.height / t.width), rect, false);
  }

  // ---------- sequence ----------
  function buildSeq() {
    seq = [];
    for (const [g] of CHAPTERS) {
      const ps = items().filter(p => p.group === g);
      if (!ps.length || (filter !== 'all' && filter !== g)) continue;
      if (filter === 'all') seq.push({ chapter: g, count: ps.length });
      seq.push(...ps);
    }
    buildScale(); buildSheet();
  }

  const cache = new Map();
  function load(p) {
    if (cache.has(p.id)) return cache.get(p.id);
    const pr = new Promise(res => {
      const im = new Image(); im.decoding = 'async';
      if (p.src) im.crossOrigin = 'anonymous';
      im.onload = () => res(im); im.onerror = () => res(null); im.src = src(p, 's');
    });
    cache.set(p.id, pr); return pr;
  }

  let token = 0;
  async function go(i, opts = {}) {
    if (!seq.length) return;
    idx = (i + seq.length) % seq.length; const it = seq[idx], my = ++token;
    hideFix(); markScale(); $('#hint').classList.add('gone');
    if (it.chapter) {
      const n = CHAPTERS.findIndex(c => c[0] === it.chapter) + 1;
      words(mob() ? NAME[it.chapter].toUpperCase().split(' ') : [NAME[it.chapter].toUpperCase()], .7);
      setCap(`<div class="n">${String(n).padStart(2, '0')}<small>chapter</small></div><div class="t">${NAME[it.chapter]}</div><div class="s">${it.chapter === 'reels' ? `${it.count} films, cut to music · sound on` : `${it.count} photographs`}</div>`, `Chapter: ${NAME[it.chapter]}`);
    } else {
      const im = await load(it); if (my !== token) return;
      if (!im) { setCap(`<div class="t">${title(it)}</div><div class="s">This photograph could not be loaded.</div>`, title(it)); return; }
      if (!it.w) { it.w = im.naturalWidth; it.h = im.naturalHeight; }
      rect = fit(it.w, it.h, it.w > it.h * 1.6);
      const sw = ISO[iso].sw, sh = Math.round(sw * it.h / it.w);
      const ok = sample(im, sw, sh, rect, it.tone === 'color');
      preloadPrint(it);
      if (!ok) { live = 0; dust(0); showFix(true); }
      const pos = seq.slice(0, idx + 1).filter(x => !x.chapter && !x.reel).length, tot = seq.filter(x => !x.chapter && !x.reel).length;
      if (it.reel) {
        const r = it.reel;
        setCap(`<div class="n">${dur(r.duration)}<small>reel</small></div><div class="t">${r.name} reel</div><div class="s">${r.film} · ${r.photos} photographs, cut to music</div><div class="k">${it.tone === 'color' ? '<i>Dye clouds</i> · colour' : '<i>Silver</i> · black &amp; white'}</div><div class="btns"><button class="origBtn" data-reel>Play · sound on</button></div>`,
          `${r.name} reel. ${r.film}, ${r.photos} photographs, cut to music`);
      } else
      setCap(`<div class="n">${String(pos).padStart(2, '0')}<small>/ ${tot}</small></div><div class="t">${title(it)}</div><div class="s">${line(it)}</div><div class="k">${it.tone === 'color' ? '<i>Dye clouds</i> · colour' : '<i>Silver</i> · black &amp; white'}</div><div class="btns">${it.original ? `<button class="origBtn" data-orig>Original · ${it.mb} MB</button>` : ''}${has3d(it) ? `<button class="origBtn" data-3d>3D · ${it.splat.mb} MB</button>` : ''}</div>`,
        `${title(it)}. ${line(it)}`);
      if (!opts.keepHash) history.replaceState(null, '', '#' + encodeURIComponent(it.id));
    }
    // preload neighbours
    for (const d of [1, 2, -1]) { const n = seq[(idx + d + seq.length) % seq.length]; if (n && !n.chapter) load(n); }
    $('#count').textContent = `${live.toLocaleString('en-US')} grains · ISO ${iso}`;
    markSheet();
  }
  function intro() {
    idx = -1; token++; hideFix(); markScale();
    words(['WEN'], .9);
    setCap('', 'WEN');
    $('#count').textContent = `${live.toLocaleString('en-US')} grains · ISO ${iso}`;
    $('#hint').classList.remove('gone');
    history.replaceState(null, '', location.pathname + location.search);
  }
  function setCap(html, label) { document.body.classList.toggle('noPhoto', !(seq[idx] && !seq[idx].chapter)); $('#cap').innerHTML = html; cv.setAttribute('aria-label', label + ', drawn in grains'); }

  // ---------- physics + render ----------
  let mx = -1e4, my = -1e4, down = false, last = performance.now(), active = performance.now(), sleeping = false;
  // if frames run slow while the grains are moving, use fewer grains (at most twice)
  let fr = 0, ft = 0, cuts = 0;
  const idle0 = now => now - active > 2500;
  function perf(ms) {
    if (ms > 100 || cuts >= 2) return; fr++; ft += ms;
    if (fr < 90) return;
    if (ft / fr > 24) { cuts++; budget *= .7; alloc(); refit(); }
    fr = ft = 0;
  }
  function wake() { active = performance.now(); if (sleeping) { sleeping = false; requestAnimationFrame(tick); } }
  function tick(now) {
    if (document.hidden) { sleeping = true; return; }
    const raw = now - last, dt = Math.min(2, raw / 16.67); last = now;
    if (!idle0(now)) perf(raw);
    const idle = now - active > 2500;
    const R = mob() ? 70 : 95, R2 = R * R, k = .035 * dt, damp = Math.pow(.86, dt), jit = reduced || idle ? 0 : .35;
    let energy = 0;
    for (let i = 0; i < N; i++) {
      let vx = VX[i] + (TX[i] - X[i]) * k, vy = VY[i] + (TY[i] - Y[i]) * k;
      const dx = X[i] - mx, dy = Y[i] - my, d2 = dx * dx + dy * dy;
      if (d2 < R2 && !down) { const f = (1 - d2 / R2) * 2.6 * dt / Math.sqrt(d2 + 1); vx += dx * f; vy += dy * f; }
      vx = vx * damp + (Math.random() - .5) * jit; vy = vy * damp + (Math.random() - .5) * jit;
      VX[i] = vx; VY[i] = vy; X[i] += vx * dt; Y[i] += vy * dt; energy += Math.abs(vx) + Math.abs(vy);
    }
    cx.globalCompositeOperation = 'source-over'; cx.fillStyle = '#0a0a09'; cx.fillRect(0, 0, W, H);
    cx.globalCompositeOperation = 'lighter';
    const g = ISO[iso].size * (mob() ? 1.1 : 1) * Math.min(1.35, 1 / Math.sqrt(budget));
    for (let b = 0; b < buckets.length; b++) { cx.fillStyle = palette[b]; const L = buckets[b]; for (let j = 0; j < L.length; j++) { const i = L[j]; cx.fillRect(X[i], Y[i], g, g); } }
    // settled and nobody touching: stop drawing until something changes
    if (idle && energy / N < .004) { sleeping = true; return; }
    requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });

  // ---------- fixing bath: hold to reveal the actual print ----------
  const fix = $('#fix'); let holdT = 0, fixWant = false;
  // full-size prints are fetched as soon as a frame is shown, so holding is instant
  const prints = new Map();
  function preloadPrint(it) {
    const url = src(it); if (prints.has(url)) return;
    const im = new Image(); im.decoding = 'async'; im.src = url; prints.set(url, im);
    if (prints.size > 12) prints.delete(prints.keys().next().value);
  }
  function showFix(stay) {
    const it = seq[idx]; if (!it || it.chapter) return;
    const url = src(it); fixWant = true;
    fix.dataset.stay = stay ? '1' : '';
    $('#printBtn').setAttribute('aria-pressed', 'true');
    Object.assign(fix.style, { left: rect.x + 'px', top: rect.y + 'px', width: rect.w + 'px', height: rect.h + 'px' });
    if (fix.dataset.url === url && fix.complete && fix.naturalWidth) { fix.classList.add('on'); return; }
    // new picture: snap the old print away (no fade) and only fade in once the right image has loaded
    fix.style.transition = 'none'; fix.classList.remove('on'); void fix.offsetWidth; fix.style.transition = '';
    fix.dataset.url = url; fix.alt = title(it);
    fix.onload = () => { if (fixWant && fix.dataset.url === url) fix.classList.add('on'); };
    fix.src = url;
    if (fix.complete && fix.naturalWidth) fix.onload();
  }
  function hideFix(force) { if (fix.dataset.stay && !force) return; fixWant = false; fix.classList.remove('on'); fix.dataset.stay = ''; $('#printBtn').setAttribute('aria-pressed', 'false'); }
  const toggleFix = () => fixWant ? hideFix(true) : showFix(true);

  // ---------- input ----------
  let sx = null, sy = null;
  cv.addEventListener('pointermove', e => { mx = e.clientX; my = e.clientY; wake(); if (e.pointerType !== 'mouse' && sx != null && Math.hypot(e.clientX - sx, e.clientY - sy) > 12) clearTimeout(holdT); });
  cv.addEventListener('pointerleave', () => { mx = my = -1e4; });
  cv.addEventListener('pointerdown', e => { down = true; sx = e.clientX; sy = e.clientY; wake(); holdT = setTimeout(() => showFix(false), e.pointerType === 'mouse' ? 160 : 380); });
  // a long press must not open the browser's menu (Android) or start selecting (iOS)
  cv.addEventListener('contextmenu', e => e.preventDefault());
  // if the browser takes the touch anyway (pointercancel), end the hold and the stirring cleanly
  addEventListener('pointercancel', () => { down = false; clearTimeout(holdT); if (!fix.dataset.stay) hideFix(); mx = my = -1e4; sx = null; });
  addEventListener('pointerup', e => {
    down = false; clearTimeout(holdT); if (!fix.dataset.stay) hideFix();
    if (sx != null && e.pointerType !== 'mouse') {
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 50) step(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : -1) : (dy < 0 ? 1 : -1));
      mx = my = -1e4;
    }
    sx = null;
  });
  const step = d => { if (idx === -1 && d < 0) return; if (idx === seq.length - 1 && d > 0) return intro(); if (idx === 0 && d < 0) return intro(); go(idx + d); };
  let acc = 0, lock = 0;
  addEventListener('wheel', e => {
    if (e.target.closest('.panel') || viewerOn() || window.splat3d?.isOpen() || window.reels?.isOpen()) return;
    e.preventDefault(); const now = performance.now(); if (now < lock) return;
    acc += Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(acc) > 40) { step(acc > 0 ? 1 : -1); acc = 0; lock = now + 650; }
  }, { passive: false });
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (viewerOn()) { if (e.key === 'Escape') closeViewer(); else if (e.key === '0') vFit(); return; }
    if (window.reels?.isOpen()) {
      if (e.key === 'Escape') window.reels.close();
      else if (e.key === ' ' || e.key === 'k' || e.key === 'p' || e.key === 'P') { e.preventDefault(); window.reels.toggle(); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); window.reels.seek(e.key === 'ArrowRight' ? 5 : -5); }
      return;
    }
    if ((e.key === 'p' || e.key === 'P' || e.key === 'Enter') && seq[idx]?.reel && !e.target.closest('button,a')) { e.preventDefault(); return playReel(seq[idx]); }
    if (window.splat3d?.isOpen()) { if (e.key === 'Escape' || e.key === 'd' || e.key === 'D') window.splat3d.close(); return; }
    if (e.key === 'Escape') { if (document.querySelector('.panel.on')) return closePanels(); return hideFix(true); }
    if ((e.key === 'o' || e.key === 'O') && seq[idx]?.original) return openViewer(seq[idx]);
    if ((e.key === 'd' || e.key === 'D') && seq[idx] && has3d(seq[idx])) { hideFix(true); return open3d(seq[idx]); }
    if (e.target.closest('.panel') && !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'j'].includes(e.key)) { e.preventDefault(); step(1); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'k'].includes(e.key)) { e.preventDefault(); step(-1); }
    else if ((e.key === 'f' || e.key === 'F') && !e.repeat) toggleFix();
    else if (e.key === 'i' || e.key === 'I') togglePanel('#index');
    else if (e.key === 'Home') intro();
  });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { alloc(); hideFix(true); idx < 0 ? intro() : go(idx, { keepHash: true }); }, 120); });

  // ---------- chapters, scale, index ----------
  const tabs = $('#tabs');
  function buildTabs() {
    const present = CHAPTERS.filter(([g]) => items().some(p => p.group === g));
    tabs.innerHTML = [['all', 'All'], ...present].map(([k, l]) => `<button data-k="${k}" aria-pressed="${k === filter}">${l}</button>`).join('');
  }
  tabs.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    filter = b.dataset.k; tabs.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    buildSeq(); go(0);
  });
  const sc = $('#scale'), tip = $('#tip');
  function buildScale() {
    sc.innerHTML = seq.map((p, i) => `<button data-i="${i}" class="${p.chapter ? 'ch' : ''}" aria-label="${p.chapter ? 'Chapter: ' + NAME[p.chapter] : (i + 1) + ': ' + title(p)}"></button>`).join('');
  }
  function markScale() { sc.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === idx)); }
  sc.addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(+b.dataset.i); });
  sc.addEventListener('mousemove', e => {
    const b = e.target.closest('button'); if (!b) { tip.style.opacity = 0; return; }
    const p = seq[+b.dataset.i]; tip.textContent = p.chapter ? NAME[p.chapter] : `${NAME[p.group]} · ${title(p)}`; tip.style.opacity = 1;
    const r = b.getBoundingClientRect(); tip.style.left = (r.left - tip.offsetWidth - 10) + 'px'; tip.style.top = (r.top + r.height / 2 - 11) + 'px';
  });
  sc.addEventListener('mouseleave', () => tip.style.opacity = 0);

  const sheet = $('#sheets');
  function buildSheet() {
    let h = '', g = null;
    seq.forEach((p, i) => {
      if (p.chapter) return;
      if (p.group !== g) { if (g !== null) h += '</div>'; g = p.group; h += `<h2>${NAME[g]} <small>${seq.filter(x => !x.chapter && x.group === g).length}</small></h2><div class="sheet">`; }
      h += `<button data-i="${i}" aria-label="${title(p)}, ${line(p)}"><img src="${src(p, 's')}" alt="" loading="lazy"></button>`;
    });
    sheet.innerHTML = h + (g !== null ? '</div>' : '');
  }
  function markSheet() { sheet.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.i === idx)); }
  let pv;
  sheet.addEventListener('mouseover', e => { const b = e.target.closest('button'); if (!b || mob()) return; clearTimeout(pv); pv = setTimeout(() => go(+b.dataset.i), 140); });
  sheet.addEventListener('focusin', e => { const b = e.target.closest('button'); if (b && !mob()) go(+b.dataset.i); });
  sheet.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; clearTimeout(pv); closePanels(); go(+b.dataset.i); });

  function togglePanel(sel) {
    const el = $(sel), on = !el.classList.contains('on');
    closePanels(true); if (!on) return refit();
    el.classList.add('on'); panelOpen = sel === '#index';
    document.querySelectorAll('[data-panel]').forEach(b => b.setAttribute('aria-pressed', b.dataset.panel === sel));
    el.querySelector('.close').focus({ preventScroll: true });
    if (panelOpen) { refit(); sheet.querySelector('button.on')?.scrollIntoView({ block: 'center' }); }
  }
  function closePanels(silent) {
    const was = panelOpen;
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('on')); panelOpen = false;
    document.querySelectorAll('[data-panel]').forEach(b => b.setAttribute('aria-pressed', 'false'));
    if (!silent && was) refit();
  }
  function refit() { hideFix(true); idx < 0 ? intro() : go(idx, { keepHash: true }); }
  document.querySelectorAll('[data-panel]').forEach(b => b.addEventListener('click', () => togglePanel(b.dataset.panel)));
  document.querySelectorAll('.panel .close').forEach(b => b.addEventListener('click', () => closePanels()));
  $('#home').addEventListener('click', () => { closePanels(true); intro(); });
  $('#printBtn').addEventListener('click', toggleFix);
  $('#cap').addEventListener('click', e => {
    if (!seq[idx]) return;
    if (e.target.closest('[data-orig]')) openViewer(seq[idx]);
    else if (e.target.closest('[data-3d]')) { hideFix(true); open3d(seq[idx]); }
    else if (e.target.closest('[data-reel]')) playReel(seq[idx]);
  });

  // ---------- original: full resolution, zoom and pan ----------
  // Loads only when asked for (originals are 8–34 MB). Shows the 1600px copy until the original arrives.
  const vw = $('#viewer'), vimg = $('#vimg');
  let vs = { s: 1, x: 0, y: 0, fit: 1, w: 0, h: 0 }, vToken = 0, vReturn = null;
  const viewerOn = () => !vw.hidden;
  function vApply() { vimg.style.transform = `translate(${vs.x}px,${vs.y}px) scale(${vs.s})`; $('#vzoom').textContent = Math.round(vs.s * 100) + '%'; }
  function vClamp() {
    const W2 = vw.clientWidth, H2 = vw.clientHeight, bar = $('.vbar').offsetHeight, iw = vs.w * vs.s, ih = vs.h * vs.s;
    vs.x = iw <= W2 ? (W2 - iw) / 2 : Math.min(0, Math.max(W2 - iw, vs.x));
    vs.y = ih <= H2 - bar ? (H2 - bar - ih) / 2 : Math.min(0, Math.max(H2 - ih, vs.y));
  }
  function vFit() { vs.fit = Math.min(vw.clientWidth / vs.w, (vw.clientHeight - $('.vbar').offsetHeight) / vs.h); vs.s = vs.fit; vClamp(); vApply(); }
  function vZoom(to, cx, cy) {
    to = Math.min(Math.max(to, vs.fit), 2); const k = to / vs.s;
    vs.x = cx - (cx - vs.x) * k; vs.y = cy - (cy - vs.y) * k; vs.s = to; vClamp(); vApply();
  }
  function openViewer(it) {
    const my = ++vToken; vReturn = document.activeElement; hideFix(true);
    vs.w = it.ow || it.w; vs.h = it.oh || it.h;
    Object.assign(vimg.style, { width: vs.w + 'px', height: vs.h + 'px' });
    vimg.src = src(it); vimg.alt = title(it); vw.hidden = false; vw.classList.add('loading'); vFit();
    $('#vinfo').textContent = `${title(it)} · loading original, ${it.mb} MB…`;
    $('#vopen').href = it.original;
    const big = new Image(); big.decoding = 'async';
    big.onload = () => { if (my !== vToken) return; vimg.src = it.original; vw.classList.remove('loading'); $('#vinfo').textContent = `${title(it)} · original, ${big.naturalWidth} × ${big.naturalHeight} px, ${it.mb} MB`; };
    big.onerror = () => { if (my === vToken) $('#vinfo').textContent = `${title(it)} · the original could not be loaded`; };
    big.src = it.original;
    $('#vclose').focus({ preventScroll: true });
  }
  function closeViewer() { vToken++; vw.hidden = true; vimg.removeAttribute('src'); vReturn?.focus?.({ preventScroll: true }); }
  $('#vclose').addEventListener('click', closeViewer);
  $('#vfit').addEventListener('click', vFit);
  vw.addEventListener('wheel', e => { e.preventDefault(); vZoom(vs.s * Math.exp(-e.deltaY * .0015), e.clientX, e.clientY); }, { passive: false });
  vw.addEventListener('dblclick', e => vZoom(vs.s > vs.fit * 1.05 ? vs.fit : 1, e.clientX, e.clientY));
  // drag to pan, pinch to zoom
  const pts = new Map(); let pinch = 0, tap = 0;
  vw.addEventListener('pointerdown', e => { if (e.target.closest('.vbar')) return; vw.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  vw.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; const [px, py] = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) vZoom(vs.s * d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; }
    else { vs.x += e.clientX - px; vs.y += e.clientY - py; vClamp(); vApply(); }
  });
  const vUp = e => {
    pts.delete(e.pointerId); if (pts.size < 2) pinch = 0;
    if (e.pointerType !== 'mouse' && e.type === 'pointerup') { const now = performance.now(); if (now - tap < 300) vZoom(vs.s > vs.fit * 1.05 ? vs.fit : 1, e.clientX, e.clientY); tap = now; }
  };
  vw.addEventListener('pointerup', vUp); vw.addEventListener('pointercancel', vUp);
  addEventListener('resize', () => { if (viewerOn()) vFit(); });

  // ISO: fine grain ↔ coarse grain
  const isoEl = $('#iso');
  isoEl.addEventListener('click', e => {
    const b = e.target.closest('button[data-iso]'); if (!b) return;
    iso = +b.dataset.iso; isoEl.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    try { localStorage.setItem('silver-iso', iso); } catch {}
    alloc(); refit();
  });

  // ---------- data ----------
  async function data() {
    const r = await fetch('photos/photos.json'); if (!r.ok) throw new Error('manifest ' + r.status);
    ALL = await r.json();
    // 3D scenes are optional: without the list the site just has no 3D button
    try {
      const r3 = await fetch('photos/splats.json');
      if (r3.ok) { const m = await r3.json(); splatBase = m.base; for (const p of ALL) p.splat = m.photos[p.id] || null; }
    } catch {}
    // reels are optional too: without the list there is no Reels chapter
    try {
      const rr = await fetch('photos/reels.json');
      if (rr.ok) {
        const m = await rr.json(); reelBase = m.base;
        REELS = m.reels.map(r => { const p = ALL.find(x => x.id === r.poster); return p && { id: r.id, reel: r, group: 'reels', poster: r.poster, w: p.w, h: p.h, tone: r.tone, source: `${r.name} reel` }; }).filter(Boolean);
      }
    } catch {}
  }

  if (matchMedia('(hover: none)').matches) $('#hint').textContent = 'swipe to develop';
  async function start() {
    try { const s = +localStorage.getItem('silver-iso'); if (ISO[s]) iso = s; } catch {}
    isoEl.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', +x.dataset.iso === iso));
    alloc();
    try { await data(); } catch (e) { $('#cap').innerHTML = '<div class="t">The photographs could not be loaded.</div><div class="s">Try reloading the page.</div>'; console.error(e); return; }
    buildTabs(); buildSeq(); about();
    await document.fonts.load('900 100px "Big Shoulders Display"').catch(() => {});
    const h = decodeURIComponent(location.hash.slice(1)); const at = h ? seq.findIndex(p => p.id === h) : -1;   // reels too: /#reel-silver
    at >= 0 ? go(at, { keepHash: true }) : intro();
    requestAnimationFrame(tick);
  }
  function about() {
    const film = ALL.filter(p => p.roll), cams = [...new Set(ALL.filter(p => !p.roll && p.source && p.source !== 'Instax print').map(p => p.source))];
    $('#facts').innerHTML = `<dt>Frames</dt><dd>${ALL.length}</dd><dt>Film</dt><dd>${film.length}, on 35mm colour and monochrome</dd><dt>Digital</dt><dd>${cams.join(', ')}</dd>`;
  }
  start();
  window.silver = { go, intro, state: () => ({ idx, N, live, iso, seq: seq.length }) }; // handy for testing
})();
