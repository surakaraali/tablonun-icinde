// Page data written by scripts/build.mjs: painting size, image folder, sharp crops and every stop's frames.
// Frames are x, y, w, h as painting fractions: [desktop, mobile]. scripts/cut.py cuts the crops around them.
const DATA = JSON.parse(document.getElementById('tour-data').textContent);
const A = DATA.painting.w / DATA.painting.h; // painting width / height
const FULL = [0, 0, 1, 1];

// One timeline drives the camera and every text block: the opening, the stops, then the whole painting.
const KEYS = [
  { crop: DATA.crops.hero ? 'hero' : null, frame: DATA.hero, area: 'full', fill: true }, // fills the screen
  ...DATA.stops.map((s) => ({ crop: s.id, frame: s.frame })),
  { frame: [FULL, FULL], area: 'tour' },
];
const LAST = KEYS.length - 1;

// Timeline in scroll units (one unit = 75svh, see .tour in style.css).
const INTRO = 0.5, MOVE = 1, HOLD = 1.1, OUTRO = 0.9;
const DRIFT = 0.04;    // the camera keeps pushing in by 4% while a scene holds, so it never stops dead
const BASE_W = DATA.base.w;
let TOTAL = 0;
KEYS.forEach((k, i) => {
  if (i) TOTAL += MOVE;
  k.h0 = TOTAL;
  TOTAL += i === 0 ? INTRO : i === LAST ? OUTRO : HOLD;
  k.h1 = TOTAL;
});

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIn = (t) => t * t * t;
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const tour = document.querySelector('.tour');
const stage = document.querySelector('.stage');
const canvas = document.querySelector('.paint');
const ctx = canvas.getContext('2d');
const scrim = document.querySelector('.scrim');
const bar = document.querySelector('.progress');
const barFill = bar.firstElementChild;
const veil = document.querySelector('.veil');
const heroTitle = document.querySelector('.hero h1');
const paper = document.querySelector('.paper');
tour.style.setProperty('--units', TOTAL);

const cues = KEYS.map((_, i) => {
  const el = document.querySelector(`.cue[data-key="${i}"]`);
  if (!el) return null;
  return { el, meta: el.querySelector('.meta'), h2: el.querySelector('h1, h2'),
           lines: [...el.querySelectorAll('.l > span')], body: el.querySelector('.body'), last: '' };
});

// ── Layout: where each frame sits on this screen ──
let W = 0, H = 0, dpr = 1, mobile = false, tourArea, edgeArea, coverK;

function areas() {
  const full = { x: 0, y: 0, w: W, h: H, pad: 1 };
  if (mobile) { const tour = { x: 0, y: 0, w: W, h: H * 0.6, pad: 0.92 }; return { full, tour, edge: tour }; }
  // edge: where a painting's edge may stop. On desktop the text column's scrim covers the tour area's left
  // part, so a detail at the painting's left edge (the Ambassadors' crucifix) must be allowed to sit clear of it.
  return { full, tour: { x: W * 0.36, y: 0, w: W * 0.64, h: H, pad: 0.84 }, edge: { x: W * 0.44, y: 0, w: W * 0.56, h: H } };
}

function camFor([x, y, w, h], area, cover, fill, bound) {
  // painting width in CSS px: the frame fits the area, or with fill the painting covers it
  const k = fill ? Math.max(area.w, area.h * A) : Math.min((area.w * area.pad) / w, (area.h * area.pad * A) / h);
  const kh = k / A;
  const fx = area.x + area.w / 2, fy = area.y + area.h / 2;
  let cu = x + w / 2, cv = y + h / 2;
  if (cover) { cu = edge(cu, fx - bound.x, bound.w, k); cv = edge(cv, fy - bound.y, bound.h, kh); }
  return { cu, cv, k, fx, fy };
}

// Clamp a camera centre (painting fraction) so the painting fills the area along one axis instead of showing
// its edge, or stays inside the area when it is smaller. The bounds swap as the size passes the area's, so no jump.
function edge(c, from, size, len) {
  const lo = from / len, hi = 1 - (size - from) / len;
  return Math.min(Math.max(c, Math.min(lo, hi)), Math.max(lo, hi));
}

function layout() {
  W = stage.clientWidth; H = stage.clientHeight;
  mobile = W / H <= 0.8 || (W < 820 && W / H <= 1.3); // the test of the tour rules in style.css: a phone held sideways sits side by side
  dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const ar = areas();
  tourArea = ar.tour; edgeArea = ar.edge;
  coverK = Math.max(tourArea.w, tourArea.h * A); // smallest painting that still fills the tour area
  KEYS.forEach((k) => {
    const frame = k.frame[mobile ? 1 : 0];
    const area = ar[k.area || 'tour'];
    k.cam = camFor(frame, area, !!k.fill || frame !== FULL, k.fill, area === tourArea ? edgeArea : area);
    k.out = hold(k.cam, 1);
  });
  sizeHero();
  dirty = true;
}

// Title: its longer word takes half of a desktop screen, or the full text width on a phone.
function sizeHero() {
  const em = heroTitle.getBoundingClientRect().width / parseFloat(getComputedStyle(heroTitle).fontSize);
  const gutter = Math.min(96, Math.max(24, W * 0.06));
  const lines = heroTitle.querySelectorAll('.l').length || 2;
  // a line is at most 19% of the height, and three lines share 38%: a phone held sideways is wide but short
  const size = Math.min(H * 0.19, (H * 0.38) / lines, mobile ? (W - 2 * gutter) / em : (W * 0.5) / em);
  stage.style.setProperty('--hero-size', `${Math.floor(size)}px`);
}

// ── Camera ──
// While a scene holds, push in slowly around the same point.
function hold(c, f) { return { ...c, k: c.k * (1 + DRIFT * f) }; }

// Between scenes: the zoom-and-pan path of van Wijk & Nuij (2003), the one d3.interpolateZoom uses.
// It keeps the apparent speed even and pulls back only as far as the hop needs.
const RHO = 2; // d3 uses √2, which here is an almost flat pan; 2 pulls back 1.05-1.3x, 1.85x on the long hop to the tortoises

function fly(a, b, f) {
  const dx = b.cu - a.cu, dy = (b.cv - a.cv) / A; // in painting widths
  const w0 = W / a.k, w1 = W / b.k, d2 = dx * dx + dy * dy; // view widths, in painting widths
  let s, w;
  if (reduced || d2 < 1e-9) { s = f; w = w0 * Math.pow(w1 / w0, f); }
  else {
    const d = Math.sqrt(d2), R2 = RHO * RHO;
    const b0 = (w1 * w1 - w0 * w0 + R2 * R2 * d2) / (2 * w0 * R2 * d);
    const b1 = (w1 * w1 - w0 * w0 - R2 * R2 * d2) / (2 * w1 * R2 * d);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
    const r = lerp(r0, r1, f);
    s = (w0 / (R2 * d)) * (Math.cosh(r0) * Math.tanh(r) - Math.sinh(r0));
    w = (w0 * Math.cosh(r0)) / Math.cosh(r);
  }
  // pull back no further than filling the tour area, unless an end of the hop shows the painting's edges itself
  const k = Math.max(W / w, Math.min(a.k, b.k, coverK));
  const fx = lerp(a.fx, b.fx, f), fy = lerp(a.fy, b.fy, f), t = edgeArea;
  return {
    k, fx, fy,
    cu: edge(a.cu + (b.cu - a.cu) * s, fx - t.x, t.w, k),
    cv: edge(a.cv + (b.cv - a.cv) * s, fy - t.y, t.h, k / A),
  };
}

function cameraAt(u) {
  for (let i = 0; i <= LAST; i++) {
    const k = KEYS[i];
    if (u > k.h1) continue;
    if (u >= k.h0 || i === 0) return hold(k.cam, easeIO(clamp01((u - k.h0) / (k.h1 - k.h0))));
    return fly(KEYS[i - 1].out, k.cam, easeIO((u - KEYS[i - 1].h1) / MOVE));
  }
  return KEYS[LAST].out;
}

// ── Images: one small base, sharp crops fetched as the camera gets near them ──
const base = new Image();
base.src = `${DATA.img}base.webp`;
const crops = {};
function want(name) {
  if (!name || crops[name]) return;
  const img = new Image();
  img.src = `${DATA.img}${name}.webp`;
  const c = (crops[name] = { img, rect: DATA.crops[name], ready: false });
  c.done = img.decode().then(() => {
    ctx.drawImage(img, -2, -2, 1, 1); // upload the texture now, not on the frame it first shows (~200 ms hitch)
    c.ready = true; dirty = true; kick();
  }).catch(() => {});
}

// Start the opening once the painting is decoded, and its sharp band too if this screen needs it (at most 1.2 s more).
let bootAt = 0, boot = reduced ? 1 : 0;
base.decode().then(() => Promise.race([crops.hero && crops.hero.done, new Promise((r) => setTimeout(r, 1200))]))
  .then(() => { stage.classList.add('ready'); bootAt = performance.now(); dirty = true; kick(); });

function draw(cam, view) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!base.complete || !base.naturalWidth) return;
  ctx.imageSmoothingQuality = 'medium'; // 'high' drops one frame in seven on a Retina Mac in Chrome, and looks the same
  const k = cam.k, kh = k / A;
  const ox = cam.fx - cam.cu * k, oy = cam.fy - cam.cv * kh;
  const layers = [[base, 0, 0, 1, 1, 1]];

  const upscale = (k * dpr) / base.naturalWidth; // above 1 the base image runs out of pixels
  if (upscale >= 1) {
    const v = [(view.x - ox) / k, (view.y - oy) / kh, view.w / k, view.h / kh];
    for (const name in crops) {
      const c = crops[name];
      if (!c.ready) continue;
      const [x, y, w, h] = c.rect;
      const ix = Math.max(0, Math.min(x + w, v[0] + v[2]) - Math.max(x, v[0]));
      const iy = Math.max(0, Math.min(y + h, v[1] + v[3]) - Math.max(y, v[1]));
      // fade a crop in only once it covers most of the view, so its edge never shows as a seam
      const alpha = smooth(0.8, 0.98, (ix * iy) / (v[2] * v[3])) * smooth(1, 1.35, upscale);
      if (alpha < 0.01) continue;
      // an opaque crop over the whole screen hides every layer under it: skip drawing those
      if (alpha === 1 && ox + x * k <= 0 && oy + y * kh <= 0 && ox + (x + w) * k >= W && oy + (y + h) * kh >= H) layers.length = 0;
      layers.push([c.img, x, y, w, h, alpha]);
    }
  }
  for (const [img, x, y, w, h, alpha] of layers) {
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, ox + x * k, oy + y * kh, w * k, h * kh);
  }
  ctx.globalAlpha = 1;
}

// ── Text: each block rides the same timeline as the camera ──
function cueState(i, u) {
  const k = KEYS[i];
  // the title arrives with the opening and starts leaving on the first scroll
  if (i === 0) return [clamp01((boot - 0.12) / 0.55), clamp01(u / (INTRO + 0.3 * MOVE))];
  const vin = clamp01((u - (k.h0 - 0.55 * MOVE)) / (0.7 * MOVE));
  const vout = i === LAST ? 0 : clamp01((u - (k.h1 - 0.1)) / (0.5 * MOVE));
  return [vin, vout];
}

function setCue(c, vin, vout) {
  const key = `${vin.toFixed(3)}|${vout.toFixed(3)}`;
  if (key === c.last) return;
  c.last = key;
  const on = vin > 0 && vout < 1;
  c.el.style.opacity = on ? 1 : 0; // opacity, not visibility, so screen readers still read every stop
  if (!on) return;
  const n = c.lines.length, s = 0.14;
  c.lines.forEach((line, j) => {
    const a = easeOut(clamp01((vin - j * s) / (1 - (n - 1) * s)));
    const b = easeIn(clamp01((vout - j * s * 0.5) / (1 - (n - 1) * s * 0.5)));
    line.style.transform = reduced ? 'none' : `translate3d(0, ${((1 - a) - b) * 130}%, 0)`;
    // fade with the travel: scroll can stop mid-reveal, and a half-masked line shows only dots and accents
    line.style.opacity = reduced ? '' : (a * (1 - b)) ** 3;
  });
  if (reduced) c.h2.style.opacity = vin * (1 - vout);
  if (c.meta) c.meta.style.opacity = clamp01(vin * 1.6) * (1 - clamp01(vout * 1.6));
  const bi = easeOut(clamp01((vin - 0.35) / 0.65));
  c.body.style.opacity = bi * (1 - clamp01(vout * 1.8));
  c.body.style.transform = reduced ? 'none' : `translate3d(0, ${(1 - bi) * 14}px, 0)`;
}

function render(u) {
  const shade = easeIO(clamp01((u - INTRO * 0.5) / (0.9 * MOVE)));
  let cam = cameraAt(u);
  // opening: the painting settles from 6% closer while it fades in
  if (boot < 1) cam = { ...cam, k: cam.k * (1 + 0.06 * (1 - easeOut(boot))) };
  // the part of the screen a sharp crop must cover: all of it on the opening, the tour area after
  const t = tourArea;
  draw(cam, { x: lerp(0, t.x, shade), y: lerp(0, t.y, shade), w: lerp(W, t.w, shade), h: lerp(H, t.h, shade) });

  // crops for the scene we are in and the next two, only where the small base image would look soft
  const at = KEYS.findIndex((k) => u <= k.h1);
  for (let i = Math.max(0, at - 1); i <= Math.min(LAST, at + 2); i++) {
    if (KEYS[i].out.k * dpr > BASE_W) want(KEYS[i].crop);
  }

  veil.style.opacity = 1 - shade;
  scrim.style.opacity = shade;
  const tourSpan = KEYS[LAST - 1].h1 - KEYS[1].h0;
  bar.style.opacity = shade * (1 - clamp01((u - KEYS[LAST - 1].h1) / 0.4));
  barFill.style.transform = `scaleX(${clamp01((u - KEYS[1].h0) / tourSpan)})`;

  cues.forEach((c, i) => c && setCue(c, ...cueState(i, u)));
}

// ── Loop: scroll sets a target, the frame loop eases toward it ──
let target = 0, cur = 0, vel = 0, last = 0, raf = 0, dirty = true, paperT = -1;

function readScroll() {
  const r = tour.getBoundingClientRect();
  target = clamp01(-r.top / (tour.offsetHeight - stage.offsetHeight)) * TOTAL;
}

function frame(now) {
  raf = 0;
  const dt = last ? Math.min(0.064, (now - last) / 1000) : 1 / 60;
  last = now;
  const before = cur;
  if (reduced) cur = target;
  else {
    // critically damped spring: a wheel step starts the camera gently instead of with a jolt
    const w = mobile ? 26 : 10, x = cur - target, e = Math.exp(-w * dt), j = (vel + w * x) * dt;
    cur = target + (x + j) * e;
    vel = (vel - w * j) * e;
    if (Math.abs(target - cur) < 0.0004 && Math.abs(vel) < 0.004) { cur = target; vel = 0; }
  }
  // the opening plays over 2.4 s on the same loop
  if (bootAt && boot < 1) { boot = clamp01((now - bootAt) / 2400); dirty = true; }
  if (cur !== before || dirty) { dirty = false; render(cur); }

  // night to plaster and back while the plaster section passes
  const p = paper.getBoundingClientRect(), vh = innerHeight;
  const t = Math.round(clamp01((vh - p.top) / (vh * 0.6)) * clamp01((p.bottom - vh * 0.25) / (vh * 0.5)) * 1000) / 1000;
  if (t !== paperT) { paperT = t; document.body.style.setProperty('--t', t); document.body.style.setProperty('--tt', clamp01((t - 0.4) / 0.2)); }

  if (cur !== target || (bootAt && boot < 1)) kick(); else last = 0;
}
function kick() { if (!raf) raf = requestAnimationFrame(frame); }

addEventListener('scroll', () => { readScroll(); kick(); }, { passive: true });
// The tour's height follows the screen's, so after a turn of the phone the same scroll offset would be
// another stop: put the reader back where they were in the tour.
let seen = '';
new ResizeObserver(() => {
  const size = `${stage.clientWidth}x${stage.clientHeight}`, keep = target;
  layout();
  if (seen && size !== seen && keep > 0 && keep < TOTAL) {
    const len = tour.offsetHeight - stage.offsetHeight;
    scrollTo({ top: tour.getBoundingClientRect().top + scrollY + (keep / TOTAL) * len, behavior: 'instant' });
  }
  seen = size;
  readScroll(); kick();
}).observe(stage);
document.fonts.ready.then(sizeHero);

layout();
readScroll();
cur = target; // start where the page already is (reload mid-tour)
kick();

