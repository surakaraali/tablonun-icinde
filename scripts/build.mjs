// Builds the static site into dist/: Turkish pages at /, English pages under /en/.
// Reads content/site.json, content/paintings/*.json and assets/img/<id>/meta.json (written by scripts/cut.py).
// Run: node scripts/build.mjs
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMS } from '../src/worker.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const LANGS = ['tr', 'en'];
const MAX_LINE = 22; // style.css caps the h2 at --cue-w / 10.5, measured on the widest 22-character line; SCHEMA.md asks for 21 to leave room
const read = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));

const site = read('content/site.json');
const paintings = readdirSync(join(ROOT, 'content/paintings'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => read(`content/paintings/${f}`))
  .sort((a, b) => a.year - b.year);

const problems = paintings.flatMap(check);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
for (const p of paintings) p.meta = read(`assets/img/${p.id}/meta.json`);

// ── Content checks: the build stops on any of these ──

function check(p) {
  const out = [], at = (msg) => out.push(`${p.id ?? '?'}: ${msg}`);
  for (const key of ['id', 'slug', 'year', 'artist', 'title', 'titleLines', 'museum', 'palette', 'lead', 'alt', 'hero', 'stops', 'outro', 'readings', 'timeline', 'visit', 'credits']) {
    if (p[key] == null) at(`missing ${key}`);
  }
  if (out.length) return out;
  if (!existsSync(join(ROOT, `assets/img/${p.id}/meta.json`))) at(`no images yet: python3 -I scripts/cut.py ${p.id}`);
  if (p.stops.length !== 7) at(`${p.stops.length} stops, expected 7`);
  const frames = [p.hero.frame, ...p.stops.map((s) => s.frame)];
  for (const f of frames) {
    if (!(Array.isArray(f) && f.length === 2 && f.every((r) => r.length === 4 && r.every((n) => n >= 0 && n <= 1)))) at(`bad frame ${JSON.stringify(f)}`);
  }
  for (const lang of LANGS) {
    for (const key of ['slug', 'title', 'titleLines', 'museum', 'lead', 'alt', 'visit', 'credits']) if (!p[key][lang]) at(`missing ${key}.${lang}`);
    const texts = [...p.stops.map((s) => s[lang]), p.outro[lang]];
    texts.forEach((t, i) => {
      if (!t?.lines?.length || !t.body) return at(`stop ${i + 1} has no ${lang} text`);
      for (const line of t.lines) if ([...line].length > MAX_LINE) at(`${lang} line over ${MAX_LINE} characters: "${line}"`);
    });
    if (p.readings[lang]?.items?.length !== 3) at(`readings.${lang} needs 3 items`);
    if (p.timeline[lang]?.items?.length !== 3) at(`timeline.${lang} needs 3 items`);
  }
  return out;
}

// ── Paths ──

const homePath = (lang) => (lang === 'tr' ? '/' : '/en/');
const pagePath = (p, lang) => (lang === 'tr' ? `/${p.slug.tr}/` : `/en/${p.slug.en}/`);
const roomsPath = (lang) => (lang === 'tr' ? '/tablolar/' : '/en/paintings/');
const ids = {
  tr: { wall: 'tablolar', suggest: 'oneri', contact: 'iletisim', after: 'okumalar' },
  en: { wall: 'paintings', suggest: 'suggest', contact: 'contact', after: 'readings' },
};

function write(path, html) {
  const file = join(DIST, path.endsWith('/') ? `${path}index.html` : path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

// ── Templates ──

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const text = (v, lang) => (typeof v === 'string' ? v : v[lang]);
const when = (p, lang) => (p.date ? p.date[lang] : String(p.year));
const lines = (list) => list.map((l) => `<span class="l"><span>${esc(l)}</span></span>`).join('');
// JSON inside a <script> block: "<" escaped so no string can close the tag.
const data = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');

function head({ lang, title, description, path, other, palette, preload = '', extra = '', index = true }) {
  const url = site.url + path;
  const style = palette ? ` style="--ground:${palette.ground};--paper:${palette.paper};--accent:${palette.accent}"` : '';
  return `<!doctype html>
<html lang="${lang}"${style}>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="theme-color" content="${palette ? palette.ground : '#3a1916'}">
  ${index ? `<link rel="canonical" href="${url}">
  <link rel="alternate" hreflang="tr" href="${site.url}${lang === 'tr' ? path : other}">
  <link rel="alternate" hreflang="en" href="${site.url}${lang === 'en' ? path : other}">
  <link rel="alternate" hreflang="x-default" href="${site.url}${lang === 'tr' ? path : other}">` : '<meta name="robots" content="noindex">'}
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${esc(site[lang].name)}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  ${index ? `<meta property="og:url" content="${url}">` : ''}
  ${extra}
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bodoni+Moda:opsz,wght@6..96,400..600&family=Libre+Bodoni:wght@400..600&display=swap">
  ${preload}
  <link rel="stylesheet" href="/style.css">
  <script type="module" src="/site.js"></script>
</head>`;
}

function nav(lang, other, { home: isHome = false, painting = null } = {}) {
  const t = site[lang], id = ids[lang], home = homePath(lang);
  const langs = ['tr', 'en'].map((l) => (l === lang
    ? `<span aria-current="true">${l.toUpperCase()}</span>`
    : `<a href="${other}" hreflang="${l}" lang="${l}" aria-label="${esc(t.nav.switch)}">${l.toUpperCase()}</a>`)).join('');
  // the paintings menu: hover opens it on a pointer device (site.js); the link itself goes to the paintings page
  const items = paintings.map((p, i) => `<li><a href="${pagePath(p, lang)}" data-thumb="/img/${p.id}/thumb.webp" data-a="${(p.meta.base.w / p.meta.base.h).toFixed(4)}"${p === painting ? ' aria-current="page"' : ''}>
            <span class="y">${esc(String(p.year))}</span><span class="t">${esc(p.title[lang])}</span><span class="m">${esc(text(p.artist, lang))}</span></a></li>`).join('\n          ');
  return `<nav class="nav" aria-label="${esc(t.nav.label)}">
    <a class="brand" href="${home}"${isHome ? ' aria-current="page"' : ''}>${esc(t.name)}</a>
    <p class="now" aria-hidden="true">${painting ? esc(painting.title[lang]) : ''}</p>
    <div class="zone">
      <ul class="links" id="links">
        <li class="has-menu"><a href="${roomsPath(lang)}" aria-haspopup="true" aria-expanded="false" aria-controls="paintings-menu">${esc(t.nav.paintings)}<svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><polyline points="4,6 8,10 12,6"/></svg></a></li>
        <li><a href="${home}#${id.suggest}">${esc(t.nav.suggest)}</a></li>
        <li><a href="${home}#${id.contact}">${esc(t.nav.contact)}</a></li>
        <li class="pill" aria-hidden="true"></li>
      </ul>
      <div class="fly" id="paintings-menu">
        <div class="shell">
          <ol class="pl">
          ${items}
          </ol>
          <div class="pv" aria-hidden="true"><img alt="" src="/img/${paintings[0].id}/thumb.webp" width="${paintings[0].meta.base.w}" height="${paintings[0].meta.base.h}" loading="lazy" decoding="async"></div>
        </div>
      </div>
    </div>
    <p class="langs">${langs}</p>
    <button class="menu" type="button" aria-expanded="false" aria-controls="links" aria-label="${esc(t.nav.menu)}"><i aria-hidden="true"></i></button>
  </nav>`;
}

// One footer for every page; a painting page adds its next painting and its sources to it.
function footer(lang, other, { next = '', credits = '' } = {}) {
  const t = site[lang], id = ids[lang], home = homePath(lang), otherLang = lang === 'tr' ? 'en' : 'tr';
  // the taste-skill footer: the close (a painting page's next painting, framed) on top, then the
  // directory and one legal line, all on one ground with no rules between
  return `<footer class="site-foot">
    ${next}
    <p class="about">${esc(t.foot.about)}</p>
    <ul class="foot-links">
      <li><a href="${roomsPath(lang)}">${esc(t.nav.paintings)}</a></li>
      <li><a href="${home}#${id.suggest}">${esc(t.nav.suggest)}</a></li>
      <li><a href="${home}#${id.contact}">${esc(t.nav.contact)}</a></li>
      <li><a href="${other}" hreflang="${otherLang}" lang="${otherLang}">${esc(t.nav.switch)}</a></li>
    </ul>
    <div class="legal">
      <p>© ${new Date().getFullYear()} ${esc(t.name)}</p>
      ${credits ? `<details class="credits"><summary>${esc(t.foot.sources)}</summary><p>${esc(credits)}</p></details>` : `<p>${esc(t.foot.images)}</p>`}
      <p>${esc(t.foot.made)}</p>
    </div>
  </footer>
  <button class="to-top" type="button" aria-label="${esc(t.foot.top)}" title="${esc(t.foot.top)}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13.5V2.5M3.5 7 8 2.5 12.5 7"/></svg></button>`;
}

function homePage(lang) {
  const t = site[lang], id = ids[lang], other = homePath(lang === 'tr' ? 'en' : 'tr');
  // the opening starts inside Starry Night's swirl, then shows the rest from the oldest
  const first = paintings.findIndex((p) => p.id === 'yildizli-gece');
  const reel = [...paintings.slice(first), ...paintings.slice(0, first)].map((p) => {
    const stop = p.stops.find((s) => s.id === p.focus) || p.stops[0];
    return {
      id: p.id, href: pagePath(p, lang), title: p.title[lang], meta: `${text(p.artist, lang)}, ${when(p, lang)}`,
      ground: p.palette.ground, w: p.meta.base.w, h: p.meta.base.h,
      frame: stop.frame[0], crop: stop.id, rect: p.meta.crops[stop.id],
    };
  });

  const r0 = reel[0];
  const field = (form, name, label, attrs, tag = 'input') => `<div class="field"><label for="${form}-${name}">${esc(label)}</label>${
    tag === 'input' ? `<input id="${form}-${name}" name="${name}" ${attrs}>` : `<textarea id="${form}-${name}" name="${name}" rows="3" ${attrs}></textarea>`}</div>`;
  // the same length limits the worker checks, so the page never lets through what the server refuses
  const lim = (form, name) => { const [, min, max] = FORMS[form].fields.find(([f]) => f === name); return `${min > 1 ? `minlength="${min}" ` : ''}maxlength="${max}"`; };
  const trap = (form) => `<div class="trap" aria-hidden="true"><label for="${form}-website">Website</label><input id="${form}-website" name="website" tabindex="-1" autocomplete="off"></div>`;
  const strings = { done: { suggest: t.suggest.done, contact: t.contact.done }, errors: t.errors };

  return `${head({
    lang, title: t.home.title, description: t.description, path: homePath(lang), other,
    preload: `<link rel="preload" as="image" href="/img/${r0.id}/${r0.crop}.webp" media="(min-width: 820px)" fetchpriority="high">
  <link rel="preload" as="image" href="/img/${r0.id}/focus-s.webp" media="(max-width: 819px)" fetchpriority="high">\n  <link rel="preload" as="image" href="/img/${r0.id}/base.webp">`,
    extra: `<meta property="og:image" content="${site.url}/img/${r0.id}/thumb.webp">
  <script>try { if (!location.hash && !sessionStorage.getItem('intro-seen') && !matchMedia('(prefers-reduced-motion: reduce)').matches) { document.documentElement.classList.add('intro-pre'); window.introLate = setTimeout(() => document.documentElement.classList.remove('intro-pre'), 4000); } } catch {}</script>
  <script type="module" src="/home.js"></script>`,
  })}
<body class="home">
  <a class="skip" href="#main">${esc(t.skipHome)}</a>
  ${nav(lang, other, { home: true })}
  <main id="main">
    <section class="opening" aria-labelledby="home-h" style="--ground:${r0.ground}">
      <div class="reel" aria-hidden="true"></div>
      <div class="opening-copy">
        <h1 class="display" id="home-h">${t.home.headline.map((l, i) => `<span class="l" style="--i:${i}"><span>${esc(l)}</span></span>`).join('')}</h1>
        <p class="lead">${esc(t.home.lead)}</p>
        <p class="showing"><span class="now-t">${esc(r0.title)}</span><span class="now-m">${esc(r0.meta)}</span></p>
        <p class="actions">
          <a class="button" href="${r0.href}" data-dive data-reel-link>${esc(t.home.discover)}</a>
          <a class="button ghost" href="${roomsPath(lang)}">${esc(t.home.all)}</a>
        </p>
      </div>
      <button class="pause" type="button" aria-pressed="false" data-pause="${esc(t.home.pause)}" data-play="${esc(t.home.play)}">${esc(t.home.pause)}</button>
    </section>
  </main>

  <!-- the end of the page, one screen: both forms and the site footer in one gilded frame -->
  <div class="closing">
    <div class="gilt canvas">
    <section class="ask" id="${id.suggest}" aria-labelledby="suggest-h">
      <div class="head"><h2 id="suggest-h">${esc(t.suggest.h)}</h2><p class="why">${esc(t.suggest.why)}</p></div>
      <form data-form="suggest" action="/api/suggestions" novalidate>
        ${field('s', 'title', t.suggest.fields.title, `required ${lim('suggestions', 'title')} autocomplete="off"`)}
        ${field('s', 'artist', t.suggest.fields.artist, `${lim('suggestions', 'artist')} autocomplete="off"`)}
        ${field('s', 'reason', t.suggest.fields.reason, lim('suggestions', 'reason'), 'textarea')}
        ${trap('s')}
        <button class="send" type="submit">${esc(t.suggest.send)}</button>
        <p class="status" role="status" aria-live="polite"></p>
      </form>
    </section>

    <section class="ask" id="${id.contact}" aria-labelledby="contact-h">
      <div class="head"><h2 id="contact-h">${esc(t.contact.h)}</h2><p class="why">${esc(t.contact.why)}</p></div>
      <form data-form="contact" action="/api/messages" novalidate>
        ${field('c', 'name', t.contact.fields.name, `required ${lim('messages', 'name')} autocomplete="name"`)}
        ${field('c', 'email', t.contact.fields.email, `required type="email" ${lim('messages', 'email')} autocomplete="email" inputmode="email"`)}
        ${field('c', 'message', t.contact.fields.message, `required ${lim('messages', 'message')}`, 'textarea')}
        ${trap('c')}
        <div class="act"><button class="send" type="submit">${esc(t.contact.send)}</button><p class="note">${esc(t.contact.note)}</p></div>
        <p class="status" role="status" aria-live="polite"></p>
      </form>
    </section>
    ${footer(lang, other)}
    </div>
  </div>
  <script id="strings" type="application/json">${data(strings)}</script>
  <script id="reel-data" type="application/json">${data(reel)}</script>
</body>
</html>
`;
}

// Every painting on its own screen and wall colour, oldest first: the home page's old rooms.
function roomsPage(lang) {
  const t = site[lang], id = ids[lang], other = roomsPath(lang === 'tr' ? 'en' : 'tr');
  const n = paintings.length, years = paintings.map((p) => p.year);
  const rooms = paintings.map((p, i) => {
    const { w, h } = p.meta.base;
    return `<article class="room" id="${esc(p.slug[lang])}-${lang === 'tr' ? 'oda' : 'room'}" aria-labelledby="room-${i}" data-title="${esc(p.title[lang])}" style="--ground:${p.palette.ground};--accent:${p.palette.accent};--a:${(w / h).toFixed(4)}">
      <div class="label">
        <p class="n">${i + 1}/${n}</p>
        <h2 id="room-${i}">${esc(p.title[lang])}</h2>
        <p class="m">${esc(text(p.artist, lang))}, ${esc(when(p, lang))}<br>${esc(p.museum[lang])}</p>
        <p class="hook">${esc(p.outro[lang].lines.join(' '))}</p>
        <a class="button" href="${pagePath(p, lang)}" data-dive>${esc(t.home.discover)}</a>
      </div>
      <a class="art" href="${pagePath(p, lang)}" data-dive tabindex="-1" aria-hidden="true">
        <img src="/img/${p.id}/base.webp" srcset="/img/${p.id}/thumb.webp ${w > h ? 960 : Math.round(960 * w / h)}w, /img/${p.id}/base.webp ${w}w" sizes="(max-width: 819px) 88vw, 52vw" width="${w}" height="${h}" alt="${esc(p.alt[lang])}" loading="lazy" decoding="async">
      </a>
    </article>`;
  }).join('\n    ');
  return `${head({
    lang, title: `${t.rooms.title} — ${t.name}`, description: t.rooms.description, path: roomsPath(lang), other,
    extra: `<meta property="og:image" content="${site.url}/img/${paintings[0].id}/thumb.webp">
  <script type="module" src="/home.js"></script>`,
  })}
<body class="rooms-page">
  <a class="skip" href="#main">${esc(t.skipHome)}</a>
  ${nav(lang, other)}
  <main id="main">
    <header class="wall-head">
      <h1>${esc(t.home.wall)}</h1>
      <p>${esc(t.rooms.count.replace('{n}', n).replace('{from}', Math.min(...years)).replace('{to}', Math.max(...years)))}</p>
    </header>
    <div class="rooms" id="${id.wall}" aria-label="${esc(t.home.wall)}">
    ${rooms}
    </div>
  </main>
  ${footer(lang, other)}
</body>
</html>
`;
}

function figure(p, f, lang) {
  const img = (i) => {
    const base = i.src === 'base.webp';
    const w = base ? p.meta.base.w : i.w, h = base ? p.meta.base.h : i.h;
    return `<img src="/img/${p.id}/${i.src}" width="${w}" height="${h}" loading="lazy" decoding="async" alt="${esc(i.alt[lang])}">`;
  };
  const copy = `<div class="copy"><h2>${esc(f[lang].h)}</h2>${f[lang].ps.map((x) => `<p>${esc(x)}</p>`).join('')}</div>`;
  if (f.kind === 'versions') {
    const a = f.images[0].src === 'base.webp' ? p.meta.base.w / p.meta.base.h : f.images[0].w / f.images[0].h;
    const duo = f.images.map((i) => `<figure>${img(i).replace('<img ', `<img style="aspect-ratio:${a.toFixed(4)}" `)}<figcaption>${esc(i.caption)}</figcaption></figure>`).join('');
    return `<div class="pair versions">${copy}<div class="duo">${duo}</div></div>`;
  }
  return `<div class="pair source"><figure class="plate">${img(f.images[0])}</figure>${copy}</div>`;
}

function paintingPage(p, lang, next) {
  const t = site[lang], id = ids[lang], otherLang = lang === 'tr' ? 'en' : 'tr', other = pagePath(p, otherLang);
  const n = p.stops.length, path = pagePath(p, lang);
  const title = `${p.title[lang]} — ${t.name}`;
  const description = `${text(p.artist, lang)}, ${p.title[lang]}, ${when(p, lang)}. ${p.lead[lang]}`;
  const stops = p.stops.map((s, i) => `<article class="cue" data-key="${i + 1}">
            <p class="meta"><span>${i + 1}/${n}</span> ${esc(s[lang].name)}</p>
            <h2>${lines(s[lang].lines)}</h2>
            <p class="body">${esc(s[lang].body)}</p>
          </article>`).join('\n          ');
  const tourData = {
    img: `/img/${p.id}/`,
    painting: p.meta.painting, base: p.meta.base, crops: p.meta.crops,
    hero: p.hero.frame,
    stops: p.stops.map((s) => ({ id: s.id, frame: s.frame })),
  };
  const r = p.readings[lang], tl = p.timeline[lang];

  return `${head({
    lang, title, description, path, other, palette: p.palette,
    preload: `<link rel="preload" as="image" href="/img/${p.id}/base.webp" fetchpriority="high">`,
    extra: `<meta property="og:image" content="${site.url}/img/${p.id}/thumb.webp">\n  <script type="module" src="/tour.js"></script>`,
  })}
<body>
  <a class="skip" href="#${id.after}">${esc(t.skipTour)}</a>
  ${nav(lang, other, { painting: p })}
  <main>
    <section class="tour" aria-label="${esc(t.tour.label)}">
      <div class="stage">
        <canvas class="paint" role="img" aria-label="${esc(p.alt[lang])}"></canvas>
        <div class="veil" aria-hidden="true"></div>
        <div class="scrim" aria-hidden="true"></div>
        <div class="cues">
          <div class="cue hero" data-key="0">
            <h1>${lines(p.titleLines[lang])}</h1>
            <div class="body">
              <p class="lead">${esc(p.lead[lang])}</p>
              <p class="hint">${esc(t.tour.hint)}</p>
            </div>
          </div>
          ${stops}
          <article class="cue" data-key="${n + 1}">
            <h2>${lines(p.outro[lang].lines)}</h2>
            <p class="body">${esc(p.outro[lang].body)}</p>
          </article>
        </div>
        <div class="progress" aria-hidden="true"><span></span></div>
      </div>
    </section>

    <section class="readings" id="${id.after}">
      <h2 class="statement">${esc(r.statement)}</h2>
      <ul class="three">
        ${r.items.map((x) => `<li><h3>${esc(x.h)}</h3><p>${esc(x.p)}</p></li>`).join('\n        ')}
      </ul>
    </section>

    <section class="paper">
      ${(p.figures || []).map((f) => figure(p, f, lang)).join('\n      ')}
      <div class="years">
        <h2 class="statement">${esc(tl.statement)}</h2>
        <ol class="timeline">
          ${tl.items.map((x) => `<li><span class="y">${esc(x.y)}</span><p>${esc(x.p)}</p></li>`).join('\n          ')}
        </ol>
      </div>
    </section>

    <section class="end">
      <p class="visit">${esc(p.visit[lang])}</p>
    </section>
  </main>
  ${footer(lang, other, {
    next: `<a class="next" href="${pagePath(next, lang)}"><span class="gilt thumb" style="--a:${(next.meta.base.w / next.meta.base.h).toFixed(4)}"><img src="/img/${next.id}/thumb.webp" alt="" loading="lazy" decoding="async"></span><span class="next-t"><span>${esc(t.tour.next)}</span><strong>${esc(next.title[lang])}</strong></span></a>`,
    credits: p.credits[lang],
  })}
  <script id="tour-data" type="application/json">${data(tourData)}</script>
</body>
</html>
`;
}

function notFoundPage() {
  const t = site.tr, e = site.en;
  return `${head({ lang: 'tr', title: `${t.notFound.title} — ${t.name}`, description: t.description, path: '/404.html', other: '/en/', index: false })}
<body>
  <a class="skip" href="#main">${esc(t.skipHome)}</a>
  ${nav('tr', '/en/')}
  <main id="main" class="lost">
    <h1>404</h1>
    <p>${esc(t.notFound.h)} <a href="${roomsPath('tr')}">${esc(t.notFound.back)}</a></p>
    <p lang="en">${esc(e.notFound.h)} <a href="${roomsPath('en')}" hreflang="en">${esc(e.notFound.back)}</a></p>
  </main>
  ${footer('tr', '/en/')}
</body>
</html>
`;
}

function sitemap() {
  const urls = LANGS.flatMap((lang) => [homePath(lang), roomsPath(lang), ...paintings.map((p) => pagePath(p, lang))]);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${site.url}${u}</loc></url>`).join('\n')}
</urlset>
`;
}

// ── Build ──

rmSync(DIST, { recursive: true, force: true });
cpSync(join(ROOT, 'assets'), DIST, { recursive: true });
for (const lang of LANGS) {
  write(homePath(lang), homePage(lang));
  write(roomsPath(lang), roomsPage(lang));
  paintings.forEach((p, i) => write(pagePath(p, lang), paintingPage(p, lang, paintings[(i + 1) % paintings.length])));
}
write('/404.html', notFoundPage());
writeFileSync(join(DIST, 'sitemap.xml'), sitemap());
writeFileSync(join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${site.url}/sitemap.xml\n`);
console.log(`built ${paintings.length} paintings × ${LANGS.length} languages into dist/`);
