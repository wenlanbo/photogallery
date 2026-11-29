// 3D view: the photograph as a 3D Gaussian splat scene, predicted from the single photo by Apple's
// SHARP model (scripts/make-splats.py) and drawn with the PlayCanvas engine.
// Desktop: drag to look around. Phone: tilt it (iOS asks for motion access on the first open).
// Until the viewer is touched or tilted, the view sways gently so it reads as 3D.
// The engine (about 1 MB) and the scene (about 5–6 MB) load only when the 3D view is opened.
// Exposes window.splat3d = { supported, open(scene, label), close(), isOpen() }
//   scene: { url, fov (vertical, degrees), z (distance to the subject), aspect (width / height) }
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const el = $('#splat'), cv = $('#scv'), info = $('#sinfo');
  const ENGINE = 'https://cdn.jsdelivr.net/npm/playcanvas@2.24.1/build/playcanvas.mjs';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = matchMedia('(hover: none)').matches;
  // SHARP scenes are made for nearby views: past a few degrees the parts the photo never showed appear
  const YAW = 5, PITCH = 3; // largest orbit, degrees
  const ZOOM = 0.9; // narrower than the photo, so the scene's edges stay out of view while orbiting
  const supported = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();

  let pc = null, app = null, cam = null, entity = null, asset = null, blobUrl = null;
  let loadedUrl = null, loadingUrl = null; // the one scene kept in memory, and the one being loaded
  let open = false, token = 0, aspect = 1.5, pivot = 3, returnFocus = null;
  let x = 0, y = 0, tx = 0, ty = 0, touched = false, t0 = 0;

  async function engine() {
    if (app) return;
    pc = await import(ENGINE);
    app = new pc.Application(cv, { graphicsDeviceOptions: { antialias: false, alpha: false } });
    // phones: 1× (splats are fill-heavy; 1.5× rendered so slowly on an iPhone that the scene looked frozen)
    app.graphicsDevice.maxPixelRatio = Math.min(devicePixelRatio || 1, touch ? 1 : 2);
    app.setCanvasFillMode(pc.FILLMODE_NONE); app.setCanvasResolution(pc.RESOLUTION_AUTO);
    cam = new pc.Entity('camera');
    cam.addComponent('camera', { clearColor: new pc.Color(0.02, 0.02, 0.02), nearClip: 0.05, farClip: 2000 });
    app.root.addChild(cam);
    app.on('update', update);
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); entity = null; asset = null; loadedUrl = null; info.textContent = '3D stopped: the phone ran out of graphics memory. Close and try again.'; });
    if (/[?&]debug\b/.test(location.search)) {   // ?debug: frame rate in the caption, to see what a phone manages
      let n = 0; app.on('update', () => n++);
      setInterval(() => { if (open && !el.classList.contains('loading')) info.textContent = info.textContent.replace(/ · \d+ fps$/, '') + ` · ${n} fps`; n = 0; }, 1000);
    }
    app.start();
  }

  function size() {
    const bar = $('.sbar').offsetHeight, aw = el.clientWidth, ah = el.clientHeight - bar;
    let w = aw, h = aw / aspect; if (h > ah) { h = ah; w = ah * aspect; }
    Object.assign(cv.style, { width: w + 'px', height: h + 'px', left: (aw - w) / 2 + 'px', top: (ah - h) / 2 + 'px' });
    app?.resizeCanvas(w, h);
  }

  // Orbit around the subject: it holds still while nearer and farther things move against it.
  function update() {
    if (!open) return;
    if (!touched && !reduced) { const t = (performance.now() - t0) / 1000; tx = Math.sin(t * .8) * .7; ty = Math.sin(t * .53) * .35; }
    x += (tx - x) * .12; y += (ty - y) * .12;
    const yaw = -x * YAW * Math.PI / 180, pitch = y * PITCH * Math.PI / 180;
    cam.setPosition(Math.sin(yaw) * Math.cos(pitch) * pivot, Math.sin(pitch) * pivot, pivot * (Math.cos(yaw) * Math.cos(pitch) - 1));
    cam.lookAt(0, 0, -pivot);
  }

  // ---------- drag (mouse and touch) ----------
  let drag = null;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, tx, ty }; touched = true; });
  cv.addEventListener('pointermove', e => {
    if (!drag) return;
    const r = cv.getBoundingClientRect();
    tx = Math.max(-1, Math.min(1, drag.tx + (e.clientX - drag.x) / (r.width * .4)));
    ty = Math.max(-1, Math.min(1, drag.ty + (e.clientY - drag.y) / (r.height * .4)));
  });
  const up = () => { drag = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

  // ---------- phone tilt ----------
  // Relative rotation: the phone's full orientation (a quaternion, so no gimbal lock when it's held
  // upright) is compared with its orientation when 3D opened, in the screen's own axes. Turning the
  // phone left/right orbits left/right, tipping it orbits up/down. Tilting past the range drags the
  // resting orientation along (a clutch), so coming back responds at once and posture changes don't
  // leave the view stuck at one side.
  const RANGE = 15, CLUTCH = 22;                  // degrees of tilt for the full orbit; where the clutch engages
  const D = Math.PI / 360;                        // degrees → half-angle radians
  const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
  const qconj = q => [q[0], -q[1], -q[2], -q[3]];
  const slerp = (a, b, t) => {                    // a and b are unit quaternions
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (d < 0) { b = b.map(v => -v); d = -d; }
    if (d > .9995) { const q = a.map((v, i) => v + (b[i] - v) * t), n = Math.hypot(...q); return q.map(v => v / n); }
    const th = Math.acos(d), s = Math.sin(th), wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
    return a.map((v, i) => v * wa + b[i] * wb);
  };
  // W3C device orientation is intrinsic Z-X'-Y'' (alpha, beta, gamma); then turn the frame to match the screen
  function orient(e) {
    const z = [Math.cos(e.alpha * D), 0, 0, Math.sin(e.alpha * D)], x = [Math.cos(e.beta * D), Math.sin(e.beta * D), 0, 0], y = [Math.cos(e.gamma * D), 0, Math.sin(e.gamma * D), 0];
    const sa = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
    return qmul(qmul(qmul(z, x), y), [Math.cos(-sa * D), 0, 0, Math.sin(-sa * D)]);
  }
  let rest = null, tilting = false;
  function onTilt(e) {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    const now = orient(e);
    if (!rest) rest = now;
    let r = qmul(qconj(rest), now); if (r[0] < 0) r = r.map(v => -v);
    const ang = 2 * Math.acos(Math.min(1, r[0])) * 180 / Math.PI;
    if (ang > CLUTCH) { rest = slerp(rest, now, 1 - CLUTCH / ang); r = qmul(qconj(rest), now); if (r[0] < 0) r = r.map(v => -v); }
    // small-angle rotation about the screen's x axis (tip) and y axis (turn), in degrees
    const pitch = 2 * r[1] * 180 / Math.PI, yaw = 2 * r[2] * 180 / Math.PI;
    if (drag) return;
    tx = Math.max(-1, Math.min(1, yaw / RANGE)); ty = Math.max(-1, Math.min(1, pitch / RANGE));
    if (!tilting && Math.abs(yaw) + Math.abs(pitch) > 1) { tilting = true; touched = true; }
  }
  // turning the phone sideways changes the screen's axes: start again from the new posture
  addEventListener('orientationchange', () => { rest = null; });
  // Must run from a tap or click: iOS only grants motion access from a user gesture.
  async function startTilt() {
    if (!touch || typeof DeviceOrientationEvent === 'undefined') return;
    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function' && (await DeviceOrientationEvent.requestPermission()) !== 'granted') return;
      addEventListener('deviceorientation', onTilt);
    } catch {}
  }

  // Download with progress, since a scene is a few megabytes and phones may be on a slow network.
  async function download(url, my, label) {
    const r = await fetch(url, { mode: 'cors' });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    const total = +r.headers.get('content-length') || 0;
    if (!r.body || !total) return r.blob();
    const reader = r.body.getReader(), parts = []; let got = 0;
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      if (my !== token) { reader.cancel(); throw new Error('cancelled'); }
      parts.push(value); got += value.length;
      info.textContent = `${label} · loading 3D, ${Math.round(got / total * 100)}% of ${(total / 1048576).toFixed(1)} MB`;
    }
    return new Blob(parts);
  }

  // Resolves once a newly added scene has really been drawn: its first depth sort is done (the engine
  // fires gsplat:sorted) and two frames have rendered. Until then the canvas stays hidden, so it never
  // shows the previous scene's last frame. Falls back after 4 s in case the event never comes.
  const drawn = () => new Promise(ok => {
    let done = false;
    const go = () => {
      if (done) return; done = true; app.scene.off('gsplat:sorted', go); clearTimeout(t);
      let n = 0; const f = () => { if (++n >= 2) { app.off('frameend', f); ok(); } }; app.on('frameend', f);
    };
    app.scene.on('gsplat:sorted', go); const t = setTimeout(go, 4000);
  });

  function drop() {
    if (app) app.renderNextFrame = true;   // draw one empty frame, so the old scene doesn't linger on the canvas
    if (entity) { entity.destroy(); entity = null; }
    if (asset) { app.assets.remove(asset); asset.unload(); asset = null; }
    if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
  }

  async function openView(scene, label) {
    if (!supported) return;
    // a second tap while this scene is loading or on screen does nothing (two decodes at once crashed iPhones)
    if (open && (loadingUrl === scene.url || loadedUrl === scene.url)) return;
    const my = ++token; returnFocus = document.activeElement;
    open = true; el.hidden = false; el.classList.add('loading');
    aspect = scene.aspect; pivot = scene.z;
    x = y = tx = ty = 0; touched = false; tilting = false; rest = null; t0 = performance.now();
    info.textContent = `${label} · loading 3D…`;
    $('#sclose').focus({ preventScroll: true });
    startTilt();
    if (entity && loadedUrl === scene.url) {   // same scene as last time: show it again, no reload
      size(); cam.camera.fov = scene.fov * ZOOM; app.autoRender = true;
      el.classList.remove('loading'); info.textContent = `${label} · ${touch ? 'drag or tilt' : 'drag'} to look around`;
      return;
    }
    // only one scene in memory: free the previous one before downloading the next
    if (app) drop(); loadedUrl = null; loadingUrl = scene.url;
    try {
      const [blob] = await Promise.all([download(scene.url, my, label), engine()]);
      if (my !== token) return;
      drop(); size();
      cam.camera.fov = scene.fov * ZOOM;
      blobUrl = URL.createObjectURL(blob);
      asset = new pc.Asset('scene', 'gsplat', { url: blobUrl, filename: 'scene.sog' });
      app.assets.add(asset);
      await new Promise((ok, no) => { asset.ready(ok); asset.once('error', no); app.assets.load(asset); });
      if (my !== token) return;
      entity = new pc.Entity('scene');
      entity.addComponent('gsplat', { asset });
      entity.setLocalEulerAngles(180, 0, 0); // SHARP uses OpenCV axes: y down, z forward
      app.root.addChild(entity);
      loadedUrl = scene.url; URL.revokeObjectURL(blobUrl); blobUrl = null;
      app.autoRender = true;
      await drawn();
      if (my !== token) return;
      el.classList.remove('loading');
      info.textContent = `${label} · ${touch ? 'drag or tilt' : 'drag'} to look around`;
    } catch (e) {
      if (my !== token) return;
      el.classList.remove('loading');
      info.textContent = `${label} · the 3D view could not be loaded`;
      console.error(e);
    } finally { if (loadingUrl === scene.url && my === token) loadingUrl = null; }
  }
  function close() {
    if (!open) return;
    token++; open = false; el.hidden = true;
    removeEventListener('deviceorientation', onTilt);
    loadingUrl = null;
    if (app) app.autoRender = false;   // the scene stays loaded, so reopening it is instant; another scene replaces it
    returnFocus?.focus?.({ preventScroll: true });
  }
  $('#sclose').addEventListener('click', close);
  addEventListener('resize', () => { if (open) size(); });

  window.splat3d = { supported, open: openView, close, isOpen: () => open };
})();
