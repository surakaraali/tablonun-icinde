// Every page: the navigation bar. Home page: the suggestion and contact forms.

// Navigation: solid once the page scrolls, out of the way while scrolling down, back when scrolling up.
const nav = document.querySelector('.nav');
const menu = nav.querySelector('.menu');
let lastY = scrollY;
addEventListener('scroll', () => {
  const y = scrollY;
  nav.classList.toggle('solid', y > 8);
  if (!nav.classList.contains('open')) nav.classList.toggle('away', y > lastY && y > 120);
  lastY = y;
}, { passive: true });
nav.addEventListener('focusin', () => nav.classList.remove('away'));

// Phones: the links fold into a menu.
function setMenu(open) {
  nav.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', open);
  menu.textContent = open ? menu.dataset.close : menu.dataset.open;
}
menu.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
nav.querySelectorAll('.links a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); menu.focus(); }
});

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
