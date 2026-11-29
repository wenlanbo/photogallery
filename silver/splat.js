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
  let open = false, token = 0, aspect = 1.5, pivot = 3, returnFocus = null;
  let x = 0, y = 0, tx = 0, ty = 0, touched = false, t0 = 0;

  async function engine() {
    if (app) return;
    pc = await import(ENGINE);
    app = new pc.Application(cv, { graphicsDeviceOptions: { antialias: false, alpha: false } });
    app.graphicsDevice.maxPixelRatio = Math.min(devicePixelRatio || 1, touch ? 1.5 : 2);
    app.setCanvasFillMode(pc.FILLMODE_NONE); app.setCanvasResolution(pc.RESOLUTION_AUTO);
    cam = new pc.Entity('camera');
    cam.addComponent('camera', { clearColor: new pc.Color(0.02, 0.02, 0.02), nearClip: 0.05, farClip: 2000 });
    app.root.addChild(cam);
    app.on('update', update);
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
  // The resting angle is wherever the phone was held at the first reading, and it drifts slowly
  // toward the current angle, so a change of posture doesn't leave the view stuck at one side.
  let rest = null, tilting = false;
  function onTilt(e) {
    if (e.beta == null || e.gamma == null) return;
    const a = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    let gx = e.gamma, gy = e.beta;
    if (a === 90) { gx = e.beta; gy = -e.gamma; } else if (a === -90 || a === 270) { gx = -e.beta; gy = e.gamma; } else if (a === 180) { gx = -e.gamma; gy = -e.beta; }
    if (!rest) rest = { x: gx, y: gy };
    rest.x += (gx - rest.x) * .01; rest.y += (gy - rest.y) * .01;
    if (drag) return;
    tx = Math.max(-1, Math.min(1, (gx - rest.x) / 15)); ty = Math.max(-1, Math.min(1, (gy - rest.y) / 15));
    if (!tilting && Math.abs(gx - rest.x) + Math.abs(gy - rest.y) > 1) { tilting = true; touched = true; }
  }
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

  function drop() {
    if (entity) { entity.destroy(); entity = null; }
    if (asset) { app.assets.remove(asset); asset.unload(); asset = null; }
    if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
  }

  async function openView(scene, label) {
    if (!supported) return;
    const my = ++token; returnFocus = document.activeElement;
    open = true; el.hidden = false; el.classList.add('loading');
    aspect = scene.aspect; pivot = scene.z;
    x = y = tx = ty = 0; touched = false; tilting = false; rest = null; t0 = performance.now();
    info.textContent = `${label} · loading 3D…`;
    $('#sclose').focus({ preventScroll: true });
    startTilt();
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
      app.autoRender = true;
      el.classList.remove('loading');
      info.textContent = `${label} · ${touch ? 'drag or tilt' : 'drag'} to look around`;
    } catch (e) {
      if (my !== token) return;
      el.classList.remove('loading');
      info.textContent = `${label} · the 3D view could not be loaded`;
      console.error(e);
    }
  }
  function close() {
    if (!open) return;
    token++; open = false; el.hidden = true;
    removeEventListener('deviceorientation', onTilt);
    if (app) { app.autoRender = false; drop(); }
    returnFocus?.focus?.({ preventScroll: true });
  }
  $('#sclose').addEventListener('click', close);
  addEventListener('resize', () => { if (open) size(); });

  window.splat3d = { supported, open: openView, close, isOpen: () => open };
})();
