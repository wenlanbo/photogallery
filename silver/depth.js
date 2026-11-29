// 3D view: a photograph plus its depth map (photos/d/<id>.png, made by scripts/make-depth.py),
// drawn with WebGL so near things shift against far things as the view moves.
// Desktop: drag to look around. Phone: tilt it (iOS asks for motion access on the first open).
// Until the viewer is touched or tilted, the view sways gently so it reads as 3D.
// Exposes window.depth3d = { supported, open(item, label), close(), isOpen() }.
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const el = $('#depth'), cv = $('#dcv'), info = $('#dinfo');
  const gl = cv.getContext('webgl', { antialias: false, premultipliedAlpha: false }) || null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const MAX = 0.035; // largest shift, as a fraction of the picture width
  const FOCUS = 0.8; // depth that stays still (1 = nearest): the subject holds, the background moves

  const VS = `attribute vec2 p; varying vec2 uv;
    void main() { uv = p * .5 + .5; uv.y = 1. - uv.y; gl_Position = vec4(p, 0., 1.); }`;
  // For each screen pixel, step from near to far along the line of possible sources and stop at
  // the first place where the depth map is at least that near. That keeps near things in front.
  const FS = `precision highp float;
    varying vec2 uv; uniform sampler2D img, dep; uniform vec2 off; uniform float zoom;
    const int STEPS = 40;
    void main() {
      vec2 base = (uv - .5) * zoom + .5;
      vec2 hit = base - off * (0. - ${FOCUS.toFixed(2)});
      float prev = 1.;
      for (int i = 0; i <= STEPS; i++) {
        float d = 1. - float(i) / float(STEPS);
        vec2 s = base - off * (d - ${FOCUS.toFixed(2)});
        float m = texture2D(dep, s).r;
        if (m >= d) {
          // refine between this step and the previous one
          float a = d, b = prev;
          for (int j = 0; j < 4; j++) {
            float c = (a + b) * .5; vec2 sc = base - off * (c - ${FOCUS.toFixed(2)});
            if (texture2D(dep, sc).r >= c) a = c; else b = c;
          }
          hit = base - off * (a - ${FOCUS.toFixed(2)});
          // If, a little way back along the ray, the scene was much farther than where the ray hit,
          // the ray ran into the side of something near: this pixel is background that the near
          // thing used to hide. Fill it from the background just beside the edge, instead of
          // smearing the near thing's edge across it.
          vec2 back = base - off * (a + .12 - ${FOCUS.toFixed(2)});
          if (texture2D(dep, back).r < a - .15) hit = back;
          break;
        }
        prev = d;
      }
      gl_FragColor = vec4(texture2D(img, clamp(hit, 0., 1.)).rgb, 1.);
    }`;

  let prog, uOff, uZoom, texImg, texDep;
  function setup() {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    uOff = gl.getUniformLocation(prog, 'off'); uZoom = gl.getUniformLocation(prog, 'zoom');
    gl.uniform1i(gl.getUniformLocation(prog, 'img'), 0); gl.uniform1i(gl.getUniformLocation(prog, 'dep'), 1);
    texImg = gl.createTexture(); texDep = gl.createTexture();
  }
  let ready = false;
  try { if (gl) { setup(); ready = true; } } catch (e) { console.warn('3D view unavailable:', e); }

  function upload(tex, unit, im) {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  const loadImg = url => new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = () => no(new Error('could not load ' + url)); i.src = url; });

  // ---------- view state ----------
  // tx/ty: where the view wants to be (-1..1 each way); x/y follow it smoothly.
  let open = false, token = 0, raf = 0, aspect = 1, returnFocus = null;
  let x = 0, y = 0, tx = 0, ty = 0, touched = false, t0 = 0;

  function size() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const bar = $('.dbar').offsetHeight, aw = el.clientWidth, ah = el.clientHeight - bar;
    let w = aw, h = aw / aspect; if (h > ah) { h = ah; w = ah * aspect; }
    Object.assign(cv.style, { width: w + 'px', height: h + 'px', left: (aw - w) / 2 + 'px', top: (ah - h) / 2 + 'px' });
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    gl.viewport(0, 0, cv.width, cv.height);
  }
  function frame(now) {
    raf = 0; if (!open) return;
    if (!touched && !reduced) { const t = (now - t0) / 1000; tx = Math.sin(t * .9) * .8; ty = Math.sin(t * .6) * .3; }
    x += (tx - x) * .12; y += (ty - y) * .12;
    // off is in texture units; the picture is zoomed in just enough that the shifted edges stay hidden
    gl.uniform2f(uOff, x * MAX, -y * MAX * aspect);
    gl.uniform1f(uZoom, 1 - 2 * MAX * Math.max(FOCUS, 1 - FOCUS) * 1.1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const moving = Math.abs(tx - x) + Math.abs(ty - y) > 1e-4;
    if (moving || (!touched && !reduced) || gyroOn) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (open && !raf) raf = requestAnimationFrame(frame); };

  // ---------- drag (mouse and touch) ----------
  let drag = null;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, tx, ty }; touched = true; });
  cv.addEventListener('pointermove', e => {
    if (!drag) return;
    const r = cv.getBoundingClientRect();
    tx = Math.max(-1, Math.min(1, drag.tx + (e.clientX - drag.x) / (r.width * .4)));
    ty = Math.max(-1, Math.min(1, drag.ty + (e.clientY - drag.y) / (r.height * .4)));
    kick();
  });
  const up = () => { drag = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

  // ---------- phone tilt ----------
  // The resting angle is wherever the phone was held when the first reading came in, and it
  // drifts slowly toward the current angle so a change of posture doesn't leave the view stuck.
  let gyroOn = false, rest = null;
  function onTilt(e) {
    if (e.beta == null || e.gamma == null) return;
    const a = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    let gx = e.gamma, gy = e.beta;
    if (a === 90) { gx = e.beta; gy = -e.gamma; } else if (a === -90 || a === 270) { gx = -e.beta; gy = e.gamma; } else if (a === 180) { gx = -e.gamma; gy = -e.beta; }
    if (!rest) rest = { x: gx, y: gy };
    rest.x += (gx - rest.x) * .01; rest.y += (gy - rest.y) * .01;
    if (drag) return;
    tx = Math.max(-1, Math.min(1, (gx - rest.x) / 18)); ty = Math.max(-1, Math.min(1, (gy - rest.y) / 18));
    if (!gyroOn) { gyroOn = true; touched = true; info.textContent = info.dataset.base + ' · tilt your phone to look around'; }
    kick();
  }
  // Must be called from a tap or click (iOS only grants motion access from a user gesture).
  async function startTilt() {
    if (!matchMedia('(hover: none)').matches || typeof DeviceOrientationEvent === 'undefined') return;
    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function' && (await DeviceOrientationEvent.requestPermission()) !== 'granted') return;
      addEventListener('deviceorientation', onTilt);
    } catch {}
  }

  // ---------- open / close ----------
  async function openView(it, label) {
    if (!ready) return;
    const my = ++token; returnFocus = document.activeElement;
    open = true; el.hidden = false; el.classList.add('loading');
    x = y = tx = ty = 0; touched = false; t0 = performance.now(); rest = null; gyroOn = false;
    info.dataset.base = label;
    info.textContent = label + ' · loading depth…';
    $('#dclose').focus({ preventScroll: true });
    startTilt();
    try {
      const [im, dm] = await Promise.all([loadImg(it.img), loadImg(it.depth)]);
      if (my !== token) return;
      aspect = im.naturalWidth / im.naturalHeight;
      upload(texImg, 0, im); upload(texDep, 1, dm);
      size(); el.classList.remove('loading');
      info.textContent = label + (matchMedia('(hover: none)').matches ? ' · drag or tilt to look around' : ' · drag to look around');
      kick();
    } catch (e) {
      if (my === token) { el.classList.remove('loading'); info.textContent = label + ' · the 3D view could not be loaded'; }
      console.error(e);
    }
  }
  function close() {
    if (!open) return;
    token++; open = false; el.hidden = true; cancelAnimationFrame(raf); raf = 0;
    removeEventListener('deviceorientation', onTilt);
    returnFocus?.focus?.({ preventScroll: true });
  }
  $('#dclose').addEventListener('click', close);
  addEventListener('resize', () => { if (open && !el.classList.contains('loading')) { size(); kick(); } });

  window.depth3d = { supported: ready, open: openView, close, isOpen: () => open };
})();
