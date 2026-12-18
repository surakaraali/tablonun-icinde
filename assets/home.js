// The opening reel on the home page (each painting zooms into one of its details or back out) with its
// first-visit opening; on the home page and the paintings page, the painting name in the nav and the
// dive into a tour.

const still = matchMedia('(prefers-reduced-motion: reduce)');
const phone = matchMedia('(max-width: 819px)'); // phones take the 1400 px copy of the detail; the same query sits on the preloads
const root = document.documentElement;
const opening = document.querySelector('.opening');
const navNow = document.querySelector('.nav .now');
const hero = opening ? openingReel() : null;

function openingReel() {
  const REEL = JSON.parse(document.getElementById('reel-data').textContent);
  const SHOW = 7000;  // ms each painting stays
  const FADE = 1400;  // ms crossfade between paintings
  const reel = opening.querySelector('.reel');
  const pauseBtn = opening.querySelector('.pause');
  const link = opening.querySelector('[data-reel-link]');
  const nowT = opening.querySelector('.now-t'), nowM = opening.querySelector('.now-m');

  // ── Geometry: the painting covers the opening, its detail sits right of the headline (centred on a phone) ──
  function place(s) {
    const W = opening.clientWidth, H = opening.clientHeight, A = s.d.w / s.d.h;
    const wide = W >= 820 && W / H >= 0.8;
    const bw = Math.max(W, H * A), bh = bw / A;
    const [x, y, w, h] = s.d.frame, cx = x + w / 2, cy = y + h / 2;
    const tx = wide ? W * 0.66 : W * 0.5, ty = wide ? H * 0.46 : H * 0.34;
    const left = Math.min(0, Math.max(W - bw, tx - cx * bw)), top = Math.min(0, Math.max(H - bh, ty - cy * bh));
    Object.assign(s.box.style, {
      left: `${left}px`, top: `${top}px`, width: `${bw}px`, height: `${bh}px`,
      transformOrigin: `${cx * bw}px ${cy * bh}px`,
    });
    // zoom until the detail fills about half the width (most of it on a phone)
    s.zoom = Math.min(3.2, Math.max(1.35, Math.min((wide ? 0.55 : 0.92) * W / (w * bw), 0.7 * H / (h * bh))));
    s.spot = { x: left + cx * bw, y: top + cy * bh };
  }

  function build(i) {
    const d = REEL[i];
    const el = document.createElement('div'); el.className = 'slide';
    const box = document.createElement('div'); box.className = 'box';
    const base = new Image(); base.className = 'b'; base.alt = ''; base.src = `/img/${d.id}/base.webp`;
    const crop = new Image(); crop.className = 'd'; crop.alt = ''; crop.src = `/img/${d.id}/${phone.matches ? 'focus-s' : d.crop}.webp`;
    const [x, y, w, h] = d.rect;
    Object.assign(crop.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
    box.append(base, crop); el.append(box);
    const s = { i, d, el, box, anims: [] };
    // both pictures decoded before the slide shows, so nothing pops in mid-zoom
    s.ready = Promise.all([base.decode(), crop.decode()]).catch(() => {});
    return s;
  }

  // ── The reel ──
  let cur = build(0), queued = null, timer = 0, due = 0, paused = false, offscreen = false;
  reel.append(cur.el);
  place(cur);

  function caption(d) {
    opening.classList.add('swap');
    setTimeout(() => {
      nowT.textContent = d.title; nowM.textContent = d.meta;
      link.href = d.href;
      opening.style.setProperty('--ground', d.ground);
      opening.classList.remove('swap');
    }, 350);
  }

  function drift(s, zoomIn, ms) {
    const a = zoomIn ? 1 : s.zoom * 0.85, b = zoomIn ? s.zoom * 0.85 : 1;
    s.anims.push(s.box.animate([{ transform: `scale(${a})` }, { transform: `scale(${b})` }],
      { duration: ms, easing: 'cubic-bezier(.37, 0, .63, 1)', fill: 'forwards' }));
  }

  async function advance() {
    const next = queued || build((cur.i + 1) % REEL.length);
    queued = null;
    await next.ready;
    if (paused || offscreen || document.hidden) { queued = next; return; }
    next.el.style.opacity = '0';
    reel.append(next.el);
    place(next);
    drift(next, next.i % 2 === 0, SHOW + FADE);
    const fade = next.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE, easing: 'ease', fill: 'forwards' });
    next.anims.push(fade);
    caption(next.d);
    const prev = cur;
    cur = next;
    fade.finished.then(() => { prev.anims.forEach((a) => a.cancel()); prev.el.remove(); }).catch(() => {});
    schedule(SHOW);
    queued = build((cur.i + 1) % REEL.length); // start loading the one after
  }

  function schedule(ms) {
    clearTimeout(timer);
    due = performance.now() + ms;
    timer = setTimeout(advance, ms);
  }

  function hold(on) {
    if (on) {
      clearTimeout(timer);
      due -= performance.now(); // keep what was left
      reel.getAnimations({ subtree: true }).forEach((a) => a.pause());
    } else if (!still.matches) {
      reel.getAnimations({ subtree: true }).forEach((a) => a.play());
      schedule(Math.max(600, due));
    }
  }
  sync.stopped = false;
  function sync() {
    const stop = paused || offscreen || document.hidden;
    if (stop === sync.stopped) return;
    sync.stopped = stop;
    hold(stop);
  }

  pauseBtn.addEventListener('click', () => {
    paused = !paused;
    pauseBtn.setAttribute('aria-pressed', paused);
    pauseBtn.textContent = paused ? pauseBtn.dataset.play : pauseBtn.dataset.pause;
    sync();
  });
  new IntersectionObserver(([e]) => { offscreen = !e.isIntersecting; sync(); }).observe(opening);
  document.addEventListener('visibilitychange', sync);
  // the opening's own size, not the window's: an in-app browser (LinkedIn) can lay the page out small first and
  // grow it without a resize event, which left the painting short of the right and bottom edges
  new ResizeObserver(() => place(cur)).observe(opening);

  // ── Opening: on the first visit of a session the screen opens from a small window on the detail ──
  async function start() {
    if (still.matches) { pauseBtn.hidden = true; return; } // one still painting, nothing moves
    const intro = root.classList.contains('intro-pre');
    clearTimeout(window.introLate); // the page's own 4 s fallback, for when this script never arrives
    if (!intro) { drift(cur, true, SHOW + FADE); schedule(SHOW); return; }

    // the small window sits on the detail at once; it opens when the pictures are in
    const W = opening.clientWidth, H = opening.clientHeight;
    const ww = Math.min(W * (W >= 820 ? 0.24 : 0.6), 420), wh = Math.min(H * 0.36, ww * 1.3);
    const t = Math.max(0, cur.spot.y - wh / 2), l = Math.max(0, cur.spot.x - ww / 2);
    reel.style.clipPath = `inset(${t}px ${Math.max(0, W - l - ww)}px ${Math.max(0, H - t - wh)}px ${l}px)`;
    cur.box.style.transform = `scale(${cur.zoom})`;
    await Promise.race([cur.ready, new Promise((r) => setTimeout(r, 2500))]);
    reel.getBoundingClientRect(); // commit the closed window before it opens

    root.classList.replace('intro-pre', 'intro-run');
    reel.style.transition = 'clip-path 1.6s cubic-bezier(.22, 1, .36, 1)';
    reel.style.clipPath = 'inset(0px 0px 0px 0px)';
    cur.anims.push(cur.box.animate([{ transform: `scale(${cur.zoom})` }, { transform: 'scale(1)' }],
      { duration: 2800, delay: 150, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'forwards' }));
    try { sessionStorage.setItem('intro-seen', '1'); } catch {}
    setTimeout(() => {
      root.classList.remove('intro-run');
      reel.style.transition = ''; reel.style.clipPath = '';
    }, 3700);
    schedule(SHOW - 1500);
  }
  start();

  // the dive from the opening: the painting keeps zooming in where it is
  return {
    dive() {
      if (!sync.stopped) hold(true);
      sync.stopped = true;
      const from = getComputedStyle(cur.box).transform;
      const anim = cur.box.animate([{ transform: from }, { transform: `${from === 'none' ? '' : from} scale(1.7)` }],
        { duration: 900, easing: 'cubic-bezier(.7, 0, .25, 1)', fill: 'forwards' });
      return { anim, ground: cur.d.ground };
    },
    resume() { sync.stopped = undefined; sync(); },
  };
}

// ── The painting name in the nav follows the room on screen (empty on the opening and the forms), and so
// does the bar's colour on the paintings page, which would otherwise keep the site's red over every room ──
const watch = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    navNow.textContent = e.target.dataset.title || '';
    if (e.target.matches('.room')) navNow.parentElement.style.setProperty('--ground', e.target.style.getPropertyValue('--ground'));
  }
}, { rootMargin: '-50% 0px -50% 0px' });
document.querySelectorAll('.opening, .room, .ask').forEach((el) => watch.observe(el));

// ── The dive: the painting fills the screen, its wall colour closes over it, then the tour opens ──
const veil = document.createElement('div'); veil.className = 'dive-veil'; document.body.append(veil);
let diving = [];
const prefetched = new Set();
document.addEventListener('pointerover', (e) => {
  const a = e.target.closest?.('[data-dive]');
  if (!a || prefetched.has(a.href)) return;
  prefetched.add(a.href);
  const l = document.createElement('link'); l.rel = 'prefetch'; l.href = a.href; document.head.append(l);
});
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-dive]');
  if (!a || (!hero && !a.closest('.room')) || still.matches || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const room = a.closest('.room');
  let ground;
  if (room) {
    const art = room.querySelector('.art'), r = art.getBoundingClientRect();
    const k = Math.max(innerWidth / r.width, innerHeight / r.height);
    const dx = innerWidth / 2 - (r.left + r.width / 2), dy = innerHeight / 2 - (r.top + r.height / 2);
    room.style.zIndex = '50';
    diving.push(art.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${k})` }],
      { duration: 800, easing: 'cubic-bezier(.7, 0, .25, 1)', fill: 'forwards' }));
    diving.push({ cancel: () => { room.style.zIndex = ''; } });
    ground = room.style.getPropertyValue('--ground');
  } else {
    const d = hero.dive();
    diving.push(d.anim);
    ground = d.ground;
  }
  veil.style.setProperty('--dive', ground);
  const close = veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, delay: 560, easing: 'ease-in', fill: 'forwards' });
  diving.push(close);
  close.finished.then(() => { location.href = a.href; }).catch(() => {});
});
// Back from a tour, the page may come out of the back/forward cache mid-dive: undo it.
addEventListener('pageshow', (e) => {
  if (!e.persisted || !diving.length) return;
  diving.forEach((d) => d.cancel());
  diving = [];
  hero?.resume();
});
