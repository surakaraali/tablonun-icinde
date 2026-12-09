// Every page: the navigation bar. Home page: the suggestion and contact forms.

// Navigation: solid once the page scrolls, out of the way while scrolling down, back when scrolling up.
const nav = document.querySelector('.nav');
const menu = nav.querySelector('.menu');
let lastY = scrollY;
const closing = document.querySelector('.closing'); // home: its frame reaches the top edge, so the bar keeps off its top rail
addEventListener('scroll', () => {
  const y = scrollY, top = closing ? closing.getBoundingClientRect().top : Infinity;
  nav.classList.toggle('solid', y > 8);
  if (!nav.classList.contains('open') && !nav.classList.contains('menu-open')) nav.classList.toggle('away', (y > lastY && y > 120) || (top < 72 && top > -40));
  lastY = y;
}, { passive: true });

// Back to top: in the corner once the page has scrolled half a screen. On phones it waits while the
// tour runs, because the tour's text sits at the bottom of the screen there.
const toTop = document.querySelector('.to-top');
const tour = document.querySelector('.tour');
const narrow = matchMedia('(max-width: 819px), (max-aspect-ratio: 4/5)');
function showTop() {
  if (!toTop) return;
  const inTour = tour && narrow.matches && tour.getBoundingClientRect().bottom > innerHeight;
  toTop.classList.toggle('show', scrollY > innerHeight / 2 && !inTour);
}
addEventListener('scroll', showTop, { passive: true });
showTop();
// on a tour page the camera rewinds on the way up
toTop?.addEventListener('click', () => {
  scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  nav.querySelector('.brand').focus({ preventScroll: true });
});

// Phones: the links fold into a full-screen menu.
function setMenu(open) {
  nav.classList.toggle('open', open);
  if (open) nav.classList.remove('away'); // a transform on the bar would trap the fixed menu inside it
  menu.setAttribute('aria-expanded', open);
  document.documentElement.style.overflow = open ? 'hidden' : '';
}
menu.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
// turned sideways past the phone layout, the menu button is gone, so the menu and its scroll lock go too
matchMedia('(max-width: 719px)').addEventListener('change', (e) => { if (!e.matches) setMenu(false); });
nav.querySelectorAll('.links a').forEach((a) => a.addEventListener('click', () => setMenu(false)));

// Pointer devices: a pill slides behind the link under the pointer, and "Paintings" opens a menu
// with a preview of the hovered painting. Timings follow the navbar-effect spec the user pointed to.
const links = nav.querySelector('.links');
const pill = nav.querySelector('.pill');
const trigger = nav.querySelector('.has-menu > a');
const fly = nav.querySelector('.fly');
const preview = nav.querySelector('.pv img');
const chev = nav.querySelector('.chev polyline');
const hover = matchMedia('(hover: hover) and (min-width: 720px)');
const still = matchMedia('(prefers-reduced-motion: reduce)');
let closeTimer = 0;

for (const li of links.querySelectorAll('li:not(.pill)')) {
  li.addEventListener('mouseenter', () => {
    if (!hover.matches) return;
    pill.style.setProperty('--px', `${li.offsetLeft}px`);
    pill.style.setProperty('--pw', `${li.offsetWidth}px`);
    links.classList.add('hovering');
    if (li.classList.contains('has-menu')) openMenu(); else closeMenu(0);
  });
}
links.addEventListener('mouseleave', () => links.classList.remove('hovering'));

function openMenu() {
  clearTimeout(closeTimer);
  if (nav.classList.contains('menu-open')) return;
  nav.classList.add('menu-open');
  trigger.setAttribute('aria-expanded', 'true');
  spring(1);
}
function closeMenu(delay = 80) {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => {
    nav.classList.remove('menu-open');
    trigger.setAttribute('aria-expanded', 'false');
    spring(0);
  }, delay);
}
const zone = nav.querySelector('.zone');
zone.addEventListener('mouseleave', () => closeMenu());
fly.addEventListener('mouseenter', () => { if (hover.matches) openMenu(); });
zone.addEventListener('focusin', (e) => { if (hover.matches && (e.target === trigger || fly.contains(e.target))) openMenu(); });
zone.addEventListener('focusout', (e) => { if (!zone.contains(e.relatedTarget)) closeMenu(0); });
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (nav.classList.contains('menu-open')) { trigger.focus(); closeMenu(0); } // focus first: focusing the trigger opens the menu
  if (nav.classList.contains('open')) { setMenu(false); menu.focus(); }
});

// The preview follows the hovered or focused painting.
for (const a of fly.querySelectorAll('.pl a')) {
  const show = () => {
    fly.querySelectorAll('.pl a.on').forEach((x) => x.classList.remove('on'));
    a.classList.add('on');
    if (preview.getAttribute('src') !== a.dataset.thumb) preview.src = a.dataset.thumb;
  };
  a.addEventListener('mouseenter', show);
  a.addEventListener('focus', show);
}

// The chevron is redrawn, not rotated: its three points move on a spring (stiffness 400, damping 30).
let p = 0, v = 0, target = 0, raf = 0, last = 0;
function spring(to) {
  target = to;
  if (still.matches) { p = to; draw(); return; }
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(step); }
}
function step(now) {
  const dt = Math.min(0.032, (now - last) / 1000); last = now;
  v += (400 * (target - p) - 30 * v) * dt;
  p += v * dt;
  draw();
  raf = Math.abs(target - p) < 0.001 && Math.abs(v) < 0.001 ? (p = target, draw(), 0) : requestAnimationFrame(step);
}
function draw() {
  const side = 6 + 4 * p, mid = 10 - 4 * p;
  chev.setAttribute('points', `4,${side.toFixed(2)} 8,${mid.toFixed(2)} 12,${side.toFixed(2)}`);
}

// Forms: sent as JSON to the Worker (src/worker.js), which answers { ok } or { error: code }.
const stringsEl = document.getElementById('strings');
const strings = stringsEl && JSON.parse(stringsEl.textContent);
for (const form of document.querySelectorAll('form[data-form]')) {
  const status = form.querySelector('.status');
  const button = form.querySelector('.send');
  const say = (msg, err = false) => { status.textContent = msg; status.classList.toggle('err', err); };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const bad = [...form.elements].find((el) => el.willValidate && !el.checkValidity());
    if (bad) {
      say(bad.type === 'email' && bad.value ? strings.errors.email : strings.errors.missing, true);
      bad.focus();
      return;
    }
    const body = { ...Object.fromEntries(new FormData(form)), lang: document.documentElement.lang };
    button.disabled = true;
    say('');
    try {
      const res = await fetch(form.action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const out = await res.json().catch(() => ({}));
      if (res.ok) { form.reset(); say(strings.done[form.dataset.form]); }
      else say(strings.errors[out.error] || strings.errors.network, true);
    } catch {
      say(strings.errors.network, true);
    } finally {
      button.disabled = false;
    }
  });
}
