// Reels: the two film reels (photos/reels.json), played whole in the black viewer, with sound.
// They are the last chapter of the sequence; silver.js draws each as a frame (from its poster photo)
// and its Play button opens this player. Videos are served from Cloudflare R2 (npm run reels):
// 1080p on computers, 720p on phones.
// Exposes window.reels = { open(reel, base), close(), isOpen(), toggle(), seek(seconds) }
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const el = $('#reel'), v = $('#rv'), info = $('#rinfo'), line = $('#rline'), time = $('#rtime');
  const phone = matchMedia('(hover: none)').matches;
  const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let open = false, returnFocus = null, idleT = 0;

  function openReel(r, base) {
    returnFocus = document.activeElement; open = true;
    el.hidden = false; el.classList.add('loading'); el.classList.remove('paused');
    info.textContent = `${r.name} reel`; time.textContent = `0:00 / ${fmt(r.duration)}`; line.firstElementChild.style.width = '0';
    v.src = base + r.files[phone || innerWidth * (devicePixelRatio || 1) < 1100 ? '720' : '1080'];
    v.play().catch(() => el.classList.add('paused'));   // opened from a tap or click, so sound is allowed
    $('#rclose').focus({ preventScroll: true }); wake();
  }
  function close() {
    if (!open) return;
    open = false; v.pause(); v.removeAttribute('src'); v.load(); el.hidden = true; clearTimeout(idleT);
    returnFocus?.focus?.({ preventScroll: true });
  }
  const toggle = () => { if (open) v.paused ? v.play() : v.pause(); };

  v.addEventListener('playing', () => { el.classList.remove('loading', 'paused'); wake(); });
  v.addEventListener('waiting', () => el.classList.add('loading'));
  v.addEventListener('pause', () => { el.classList.add('paused'); el.classList.remove('idle'); });
  v.addEventListener('ended', close);   // back to the reel's frame
  v.addEventListener('error', () => { if (open && v.getAttribute('src')) { el.classList.remove('loading'); info.textContent += ' · could not be played'; } });
  v.addEventListener('timeupdate', () => {
    const d = v.duration || 1; time.textContent = `${fmt(v.currentTime)} / ${fmt(v.duration || 0)}`;
    line.firstElementChild.style.width = (v.currentTime / d * 100) + '%';
  });
  v.addEventListener('click', toggle);
  // the timeline: tap or drag to move through the reel
  const scrub = e => { const r = line.getBoundingClientRect(); if (v.duration) v.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * v.duration; };
  line.addEventListener('pointerdown', e => { line.setPointerCapture(e.pointerId); scrub(e); });
  line.addEventListener('pointermove', e => { if (line.hasPointerCapture(e.pointerId)) scrub(e); });
  // the bar fades while the reel plays, so only the photographs are on screen
  function wake() { el.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => { if (open && !v.paused) el.classList.add('idle'); }, 2500); }
  el.addEventListener('pointermove', wake); el.addEventListener('pointerdown', wake);
  $('#rclose').addEventListener('click', close);

  window.reels = { open: openReel, close, isOpen: () => open, toggle, seek: s => { if (open && v.duration) v.currentTime = Math.max(0, Math.min(v.duration, v.currentTime + s)); } };
})();
