// Records the site's promo videos: node scripts/video/record.mjs web|phone [tr|en]   (run npm run build first)
// web: 1920x1080 from a 1440x810 window. phone: 1080x1920 from a 405x720 phone. Both 60 fps, into video/.
//
// The built site plays in headless Chrome on a virtual clock: page timers, requestAnimationFrame and every CSS
// transition or Web Animation move exactly 1/60 s between two screenshots, so the tour's camera glides as it does
// in a browser however slow each screenshot is. Frames go to encode.swift (H.264 with the Mac's own encoder).
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../..');
const DIST = join(ROOT, 'dist');
const [format = 'web', lang = 'tr'] = process.argv.slice(2);
const FPS = 60;
const F = {
  web: { w: 1440, h: 810, dpr: 4 / 3, mobile: false },
  phone: { w: 405, h: 720, dpr: 8 / 3, mobile: true },
}[format];
if (!F || !['tr', 'en'].includes(lang)) throw new Error('usage: node scripts/video/record.mjs web|phone [tr|en]');
if (!existsSync(join(DIST, 'index.html'))) throw new Error('no dist/: run npm run build first');
const OUT = join(ROOT, 'video', `tablonun-icinde-${format}-${lang}.mp4`);
const STILLS = +process.env.STILLS || 0; // STILLS=30 also saves every 30th frame as a JPEG, for checking the cut
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const read = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const paintings = readdirSync(join(ROOT, 'content/paintings')).map((f) => read(`content/paintings/${f}`)).sort((a, b) => a.year - b.year);
const byId = Object.fromEntries(paintings.map((p) => [p.id, p]));
const page = (id) => (id === '/' ? (lang === 'tr' ? '/' : '/en/') : lang === 'tr' ? `/${byId[id].slug.tr}/` : `/en/${byId[id].slug.en}/`);

// ── The shots ──

// Scroll units of a tour stop, mirroring tour.js: an opening of 0.5, then for each stop a move of 1 and a hold of 1.1;
// the last key (the whole painting) holds 0.9. at(k) is the middle of key k's hold, where its text stands complete.
const at = (k) => (k === 0 ? 0 : 0.5 + k + 1.1 * (k - 1) + (k === 8 ? 0.45 : 0.55));
const END = {
  tr: { title: format === 'web' ? ['Tablonun İçinde'] : ['Tablonun', 'İçinde'], sub: 'Otuz ünlü tablonun içinde, kaydırarak yapılan turlar', url: 'tablo.surakaraali.dev' },
  en: { title: format === 'web' ? ['Inside the Painting'] : ['Inside the', 'Painting'], sub: 'Scroll tours inside thirty famous paintings', url: 'tablo.surakaraali.dev' },
}[lang];
// what the visitor suggests: a famous painting that is not on the site yet
const WISH = {
  tr: ['Çığlık', 'Edvard Munch', 'O kızıl gökyüzünün içinde gezmek isterim.'],
  en: ['The Scream', 'Edvard Munch', 'I would love to walk into that red sky.'],
}[lang];

async function film() {
  // 1. The home page's first visit: a small window on Starry Night's swirl opens to the whole screen. Then the
  //    first button dives into the painting's tour.
  await load(page('/'), "document.documentElement.classList.contains('intro-run')");
  const btn = await js("(() => { const r = document.querySelector('.opening .button[data-dive]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()");
  const press = 4.15, arrived = navigated();
  if (F.mobile) {
    await play(press + 0.88, (t) => { // stop just before the veil closes: then the page moves on by itself
      const p = (t - press + 0.25) / 0.5; // the tap ring opens around the press
      return `__tapAt(${btn[0]}, ${btn[1]}, ${p.toFixed(3)})${Math.abs(t - press) < 0.5 / FPS ? ";document.querySelector('.opening .button[data-dive]').click()" : ''}`;
    });
  } else {
    const from = [F.w * 0.7, F.h * 1.02];
    await play(press + 0.96, async (t) => { // the click lands at press + 0.08; stop just before the veil closes
      if (t < 2.8) return '';
      const e = ease(Math.min(1, (t - 2.8) / 1.15));
      const x = from[0] + (btn[0] + 18 - from[0]) * e, y = from[1] + (btn[1] + 6 - from[1]) * e;
      await mouse('mouseMoved', x, y);
      if (Math.abs(t - press) < 0.5 / FPS) await mouse('mousePressed', x, y);
      if (Math.abs(t - press - 0.08) < 0.5 / FPS) await mouse('mouseReleased', x, y);
      return `__cursor(${x}, ${y}, ${t >= press && t < press + 0.08})`;
    });
  }
  await stepUntil(arrived); // the veil closes, then the page itself moves on to the tour

  // 2. Its tour at the pace of one slow, steady scroll: the camera glides from stop to stop, about two seconds a
  //    move, and each stop's text rises and goes. The moon, the swirl, the morning star, the cypress.
  await tour(page('yildizli-gece'), [[0, 0], [1.8, 0], [19.4, at(4)]], { fresh: false });

  // 3. The way to the form: on a computer the pointer opens the menu of all thirty paintings and runs down a few,
  //    each showing its preview, then clicks Suggest; on the phone a finger opens the menu and taps Suggest.
  const toForm = navigated();
  const suggest = '.links > li:nth-child(2) a';
  if (F.mobile) await act([['.nav .menu', { glide: 0.5, click: true, rest: 1 }], [suggest, { glide: 0.25, click: true }]], { leave: true });
  else {
    await js("Promise.all([...document.querySelectorAll('.fly .pl a')].slice(0, 5).map((a) => fetch(a.dataset.thumb))).then(() => true)");
    await act([
      ['.has-menu > a', { glide: 1.1, rest: 0.55 }],
      ...[2, 3, 4, 5].map((n) => [`.fly .pl li:nth-child(${n}) a`, { glide: 0.4, rest: 0.3 }]),
      [suggest, { glide: 0.75, wait: 0.2, click: true }],
    ], { leave: true });
  }
  await stepUntil(toForm);

  // 4. The suggestion form at the foot of the home page: the camera moves in while a visitor names a painting
  //    they would like to walk through and sends it. The local server answers in place of the Worker.
  await waitFor('document.fonts.ready.then(() => true)');
  await js(`(async () => {
    scrollTo({ top: document.querySelector('.closing').getBoundingClientRect().top + scrollY, behavior: 'instant' });
    dispatchEvent(new Event('scroll'));
    for (let i = 0; i < 30; i++) await __clock.advance(${1000 / FPS}); // let the bar slide away and the page settle
    const top = document.getElementById('${lang === 'tr' ? 'oneri' : 'suggest'}').getBoundingClientRect().top;
    // a scale about a point on the screen never shows past the page's edges; the form grows from its heading
    document.body.style.transformOrigin = '${F.mobile ? '50%' : '0px'} ' + (scrollY + top + ${F.mobile ? 0 : 60}) + 'px';
    const [a, b] = ${F.mobile ? '[1.08, 1.11]' : '[1.4, 1.48]'};
    document.body.animate([{ transform: 'scale(1)', easing: 'cubic-bezier(.45, 0, .2, 1)' }, { transform: 'scale(' + a + ')', offset: 0.2 }, { transform: 'scale(' + b + ')' }], { duration: 9600, fill: 'forwards' });
    return true;
  })()`);
  await act([
    ['#s-title', { glide: 1.1, click: true, type: WISH[0] }],
    ['#s-artist', { glide: 0.55, click: true, type: WISH[1] }],
    ['#s-reason', { glide: 0.55, click: true, type: WISH[2] }],
    ['form[data-form="suggest"] .send', { glide: 0.6, wait: 0.15, click: true }],
  ], { tail: 2 });

  // 5. The wall of all thirty, pulled back from one painting, then the name and the address.
  await load('/__end.html', 'true');
  const order = paintings.filter((p) => p.id !== 'opucuk');
  const [cols, rows] = F.mobile ? [4, 8] : [6, 5];
  const focus = 14; // near the middle of the wall
  order.splice(focus, 0, byId.opucuk);
  const s = F.mobile ? { pad: 16, gap: 12, fw: 4, title: 76, sub: 18, url: 21 } : { pad: 40, gap: 28, fw: 7, title: 118, sub: 28, url: 32 };
  await js(`build(${JSON.stringify({
    paintings: order.map((p) => {
      const m = read(`assets/img/${p.id}/meta.json`).base;
      return { src: `/img/${p.id}/${p.id === 'opucuk' ? 'base' : 'thumb'}.webp`, w: m.w, h: m.h };
    }), focus, cols, rows, sizes: s, ...END,
  })})`);
  await play(5.2, (t) => (t === 0 ? 'play()' : ''));
}

// A pointer on a computer, a finger on the phone. Each step: [selector, { glide, wait, click, type, rest }]. The
// pointer glides onto the element (found again every frame, so it follows anything that moves), may click it and
// type into it, then rests. On the phone there is nothing to see while gliding; a tap ring marks each click.
// leave: the last click opens another page, so filming stops on the press and the click lands off camera.
async function act(steps, { leave = false, tail = 0 } = {}) {
  let t = 0;
  const plan = steps.map(([sel, o]) => {
    const s = { sel, from: t, glide: o.glide ?? 0.6, text: o.type || '' };
    t += s.glide + (o.wait ?? 0.1);
    if (o.click) { s.press = t; t += 0.08; }
    if (s.text) { s.typeAt = t + 0.15; t = s.typeAt + typed(s.text, s.text.length); }
    t += o.rest ?? 0;
    return s;
  });
  const last = plan.at(-1);
  const end = leave ? last.press + 0.1 : t + tail;
  let pos = [F.w * 0.74, F.h * 1.04], start = pos, cur = null, done = 0;
  const hit = (a, b) => b !== undefined && Math.abs(a - b) < 0.5 / FPS;
  const centre = (sel) => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  await play(end, async (time) => {
    const s = plan.findLast((x) => x.from <= time + 1e-9);
    if (s !== cur) { // the last letter falls due on the very frame the next step starts
      if (cur?.text && done < cur.text.length) await send('Input.insertText', { text: cur.text.slice(done) });
      cur = s; start = pos; done = 0;
    }
    const to = await centre(s.sel);
    const e = s.glide ? ease(Math.min(1, (time - s.from) / s.glide)) : 1;
    pos = [start[0] + (to[0] - start[0]) * e, start[1] + (to[1] - start[1]) * e];
    let code = '';
    if (F.mobile) {
      if (s.press !== undefined) code += `__tapAt(${to[0]}, ${to[1]}, ${((time - s.press + 0.25) / 0.5).toFixed(3)});`;
      if (hit(time, s.press) && !(leave && s === last)) code += `(() => { const el = document.querySelector(${JSON.stringify(s.sel)}); el.matches('input, textarea') ? el.focus({ preventScroll: true }) : el.click(); })();`;
    } else {
      await mouse('mouseMoved', pos[0], pos[1]);
      if (hit(time, s.press)) await mouse('mousePressed', pos[0], pos[1]);
      if (hit(time, s.press + 0.07) && !(leave && s === last)) await mouse('mouseReleased', pos[0], pos[1]);
      code += `__cursor(${pos[0]}, ${pos[1]}, ${s.press !== undefined && time >= s.press && time < s.press + 0.07});`;
    }
    if (s.text && time >= s.typeAt) {
      let n = 0;
      while (n < s.text.length && typed(s.text, n + 1) <= time - s.typeAt) n++;
      if (n > done) { await send('Input.insertText', { text: s.text.slice(done, n) }); done = n; }
    }
    return code;
  });
  if (!leave) return;
  if (F.mobile) await js(`document.querySelector(${JSON.stringify(last.sel)}).click()`);
  else await mouse('mouseReleased', pos[0], pos[1]);
}
// seconds to type the first n characters: about 17 a second, a little uneven, a short pause after a space
function typed(text, n) {
  let t = 0;
  for (let i = 0; i < n; i++) t += (0.045 + 0.03 * ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1) + (text[i - 1] === ' ' ? 0.05 : 0);
  return t;
}

// A tour page: wait for its painting, load its crops into the cache, optionally settle the camera on a stop
// off camera, then film the scroll path [[seconds, scroll units], ...].
async function tour(path, keys, { preroll = null, fresh = true } = {}) {
  // the tour waits up to 1.2 s (page time) for its sharp opening crop, so the clock runs while we wait
  const ready = "(__clock.advance(16), document.querySelector('.stage')?.classList.contains('ready'))";
  if (fresh) await load(path, ready); else await waitFor(ready);
  await js("(async () => { const d = JSON.parse(document.getElementById('tour-data').textContent); await Promise.all(['base', ...Object.keys(d.crops)].map((n) => fetch(d.img + n + '.webp'))); return true; })()");
  if (preroll !== null) {
    for (let i = 0; i < 2.7 * FPS; i++) { await js(`__go(__unitY(${preroll}));__clock.advance(${1000 / FPS})`); await sleep(12); }
  }
  const end = keys.at(-1)[0];
  await play(end, (t) => `__go(__unitY(${scrollAt(keys, t)}))`);
}
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
// the scroll from key to key: it speeds up over the first `ramp` seconds, keeps one speed, and slows down over the last
function scrollAt(keys, t, ramp = 0.9) {
  for (let i = 1; i < keys.length; i++) {
    const [t0, u0] = keys[i - 1], [t1, u1] = keys[i];
    if (t > t1) continue;
    const T = t1 - t0, a = Math.min(ramp, T / 2) / T, v = 1 / (1 - a), x = Math.min(1, Math.max(0, (t - t0) / T));
    return u0 + (u1 - u0) * (x < a ? (v * x * x) / (2 * a) : x > 1 - a ? 1 - (v * (1 - x) ** 2) / (2 * a) : v * (x - a / 2));
  }
  return keys.at(-1)[1];
}
for (const [t, u] of [[0, 0], [2, 0.155 / 0.91], [5, 0.5], [10, 1]]) { // a 10 s glide: ramps of 0.9 s, 1/0.91 a second between
  if (Math.abs(scrollAt([[0, 0], [10, 1]], t) - u) > 1e-9) throw new Error(`scrollAt(${t}) is not ${u}`);
}

// ── In the page, before any of its own scripts: the virtual clock and the pointer ──

function clock() {
  let now = 0;
  const realTimeout = setTimeout.bind(window);
  const base = Date.now();
  performance.now = () => now;
  Date.now = () => base + now;
  const rafs = new Map(), timers = new Map();
  let rafId = 0, timerId = 0;
  window.requestAnimationFrame = (cb) => (rafs.set(++rafId, cb), rafId);
  window.cancelAnimationFrame = (id) => rafs.delete(id);
  const add = (cb, ms, args, every) => (timers.set(++timerId, { at: now + Math.max(0, +ms || 0), cb, args, every }), timerId);
  window.setTimeout = (cb, ms, ...args) => add(cb, ms, args, 0);
  window.setInterval = (cb, ms, ...args) => add(cb, ms, args, Math.max(1, +ms || 0));
  window.clearTimeout = window.clearInterval = (id) => timers.delete(id);
  const born = new WeakMap();
  window.__clock = {
    async advance(ms) {
      const end = now + ms;
      for (;;) { // timers due in this step, in order
        let id = 0, t = null;
        for (const [k, v] of timers) if (v.at <= end && (!t || v.at < t.at)) { id = k; t = v; }
        if (!t) break;
        now = Math.max(now, t.at);
        if (t.every) t.at += t.every; else timers.delete(id);
        try { typeof t.cb === 'function' ? t.cb(...t.args) : (0, eval)(t.cb); } catch (e) { console.error(e); }
        await new Promise((r) => realTimeout(r, 0)); // let promise chains and other tasks it started run
      }
      now = end;
      const cbs = [...rafs.values()]; rafs.clear();
      for (const cb of cbs) try { cb(now); } catch (e) { console.error(e); }
      // CSS transitions and Web Animations: each runs from the virtual moment it was first seen
      for (const a of document.getAnimations()) {
        try {
          if (!born.has(a)) born.set(a, now);
          const t = now - born.get(a), endTime = a.effect?.getComputedTiming().endTime;
          if (Number.isFinite(endTime) && t >= endTime) { if (a.playState !== 'finished') a.finish(); }
          else { if (a.playState !== 'paused') a.pause(); a.currentTime = t; }
        } catch (e) { console.error(e); }
      }
      await new Promise((r) => realTimeout(r, 0));
      return now;
    },
  };
  const layer = () => {
    let el = document.getElementById('__rec');
    if (!el) {
      el = document.createElement('div');
      el.id = '__rec';
      el.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none';
      el.innerHTML = '<svg id="__cur" width="24" height="24" viewBox="0 0 24 24" style="position:absolute;left:0;top:0;display:none;overflow:visible;transform-origin:5px 2.5px;filter:drop-shadow(0 2px 3px rgb(0 0 0 / .4))"><path d="M5 2.5v16.8l4.3-4.1 2.9 6.6 2.7-1.2-2.9-6.5h5.9z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>'
        + '<div id="__tap" style="position:absolute;left:0;top:0;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:rgb(255 255 255 / .3);border:1.5px solid rgb(255 255 255 / .85);opacity:0"></div>';
      document.documentElement.append(el);
    }
    return el;
  };
  window.__cursor = (x, y, down) => {
    const c = layer().querySelector('#__cur');
    c.style.display = 'block';
    c.style.transform = `translate(${x - 5}px, ${y - 2.5}px) scale(${down ? 0.86 : 1})`;
  };
  window.__tapAt = (x, y, p) => {
    const el = layer().querySelector('#__tap');
    el.style.opacity = p <= 0 || p >= 1 ? 0 : Math.min(1, (1 - p) * 1.8);
    el.style.transform = `translate(${x}px, ${y}px) scale(${0.55 + p * 0.6})`;
  };
  window.__unitY = (u) => {
    const t = document.querySelector('.tour'), s = document.querySelector('.stage');
    return t.getBoundingClientRect().top + scrollY + (u / +t.style.getPropertyValue('--units')) * (t.offsetHeight - s.offsetHeight);
  };
  window.__go = (y) => { scrollTo({ top: y, behavior: 'instant' }); dispatchEvent(new Event('scroll')); };
}

// ── Plumbing: a static server for dist/, Chrome over the DevTools protocol, and the encoder ──

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain', '.xml': 'application/xml' };
const server = createServer((req, res) => {
  if (req.method === 'POST') return res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}'); // the forms, filmed
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path === '/__end.html' ? join(HERE, 'end.html') : join(DIST, path.endsWith('/') ? `${path}index.html` : path);
  if (!(file.startsWith(DIST) || file === join(HERE, 'end.html')) || !existsSync(file) || statSync(file).isDirectory()) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'max-age=3600' }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

const profile = mkdtempSync(join(tmpdir(), 'tablo-video-'));
const PORT = 9480 + Math.floor(Math.random() * 100);
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', '--hide-scrollbars', '--mute-audio', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
let targets;
for (let i = 0; !targets; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); } catch (e) { if (i > 80) throw e; await sleep(250); }
}
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map(), listeners = new Map();
ws.addEventListener('message', ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) {
    const p = pending.get(m.id); pending.delete(m.id);
    m.error ? p.reject(new Error(`${p.method}: ${m.error.message}`)) : p.resolve(m.result);
  } else if (m.method === 'Runtime.exceptionThrown') console.error('page:', m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.error('page:', m.params.args.map((a) => a.value ?? a.description).join(' '));
  else for (const f of listeners.get(m.method)?.splice(0) ?? []) f(m.params);
});
const send = (method, params = {}) => new Promise((resolve, reject) => { pending.set(++seq, { resolve, reject, method }); ws.send(JSON.stringify({ id: seq, method, params })); });
const once = (method) => new Promise((r) => { if (!listeners.has(method)) listeners.set(method, []); listeners.get(method).push(r); });
async function js(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}
async function waitFor(expr, timeout = 30000) {
  for (const t0 = Date.now(); !(await js(expr).catch(() => false));) {
    if (Date.now() - t0 > timeout) throw new Error(`timed out waiting for ${expr}`);
    await sleep(50);
  }
}
async function load(path, ready) {
  const loaded = once('Page.loadEventFired');
  await send('Page.navigate', { url: ORIGIN + path });
  await Promise.race([loaded, sleep(30000).then(() => { throw new Error(`${path} did not load`); })]);
  await waitFor('document.fonts.ready.then(() => true)');
  await waitFor(ready);
}
// the next page load, for a navigation the page starts itself (the dive)
const navigated = () => once('Page.loadEventFired');
// run the page clock, off camera, until something happens; a navigation throws away the page mid-call
async function stepUntil(promise, timeout = 20000) {
  let done = false;
  promise.then(() => { done = true; });
  for (const t0 = Date.now(); !done; await sleep(20)) {
    if (Date.now() - t0 > timeout) throw new Error('timed out waiting off camera');
    await js(`__clock.advance(${1000 / FPS})`).catch(() => {});
  }
}
const mouse = (type, x, y) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: F.w, height: F.h, deviceScaleFactor: F.dpr, mobile: F.mobile });
if (F.mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${clock})()` });

// the encoder, compiled once per change of encode.swift
const swift = join(HERE, 'encode.swift');
const bin = join(tmpdir(), `tablo-encode-${statSync(swift).mtimeMs}`);
if (!existsSync(bin)) execFileSync('xcrun', ['swiftc', '-O', '-o', bin, swift], { stdio: 'inherit' });
mkdirSync(dirname(OUT), { recursive: true });
const W = Math.round(F.w * F.dpr), H = Math.round(F.h * F.dpr);
const enc = spawn(bin, [OUT, W, H, FPS, 20_000_000], { stdio: ['pipe', 'inherit', 'inherit'] });
let frames = 0;
const t0 = Date.now();
const stills = OUT.replace(/\.mp4$/, '-stills');
if (STILLS) { rmSync(stills, { recursive: true, force: true }); mkdirSync(stills); }

// film one stretch: before each frame, step(t) may return page code to run first (scroll, pointer)
async function play(seconds, step = () => '') {
  for (let i = 0; i < Math.round(seconds * FPS); i++) {
    const pre = await step(i / FPS);
    await js(`${pre || ''};__clock.advance(${1000 / FPS})`);
    const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 92, optimizeForSpeed: true });
    const jpg = Buffer.from(data, 'base64'), head = Buffer.alloc(4);
    head.writeUInt32BE(jpg.length);
    if (!enc.stdin.write(Buffer.concat([head, jpg]))) await new Promise((r) => enc.stdin.once('drain', r));
    if (STILLS && frames % STILLS === 0) writeFileSync(join(stills, `${String(frames).padStart(5, '0')}.jpg`), jpg);
    if (++frames % 120 === 0) console.log(`${frames} frames (${(frames / FPS).toFixed(0)} s of video) in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
}

try {
  await film();
} finally {
  enc.stdin.end();
  await new Promise((r) => enc.on('close', r));
  ws.close(); server.close();
  const gone = new Promise((r) => chrome.once('exit', r));
  chrome.kill();
  await gone; // Chrome writes to its profile until it exits
  rmSync(profile, { recursive: true, force: true });
}
