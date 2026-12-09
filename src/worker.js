// Serves the static site (dist/) and takes the two forms: painting suggestions and messages.
// Each entry is stored in D1 and, when the MAILER binding exists, sent as an email.

const MAX_BODY_BYTES = 16384; // 3000 characters of curly quotes or emoji take up to 12 KB
const HOUR = 3_600_000;
const PER_HOUR_PER_IP = 5; // per form
const EMAIL = /^[^\s@<>",;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/; // an apostrophe is fine before the @, as browsers allow
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const MULTILINE = new Set(['reason', 'message']);

// What each form accepts: [field, min length, max length]. min 0 = optional.
// build.mjs writes the same limits into the form fields.
export const FORMS = {
  suggestions: { table: 'suggestions', fields: [['title', 2, 120], ['artist', 0, 120], ['reason', 0, 1000]] },
  messages: { table: 'messages', fields: [['name', 1, 80], ['email', 3, 200], ['message', 5, 3000]] },
};

class ConfigError extends Error {}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/')) return await api(request, env, ctx, url);
      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(err);
      return json({ error: 'network' }, err instanceof ConfigError ? 503 : 500);
    }
  },
};

async function api(request, env, ctx, url) {
  const key = url.pathname.slice(5);
  const form = Object.hasOwn(FORMS, key) ? FORMS[key] : null; // not __proto__ or toString
  if (!form) return json({ error: 'not_found' }, 404);
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  if (!sameOrigin(request, url)) return json({ error: 'origin' }, 403);

  const body = await readJson(request);
  if (!body) return json({ error: 'bad_request' }, 400);
  if (body.website) return json({ ok: true }); // honeypot: bots get a quiet "ok" and nothing is stored

  const entry = {};
  for (const [name, min, max] of form.fields) {
    const value = clean(body[name], !MULTILINE.has(name));
    if (value.length < min || value.length > max) return json({ error: 'missing', field: name }, 422);
    entry[name] = value;
  }
  if (entry.email !== undefined && !EMAIL.test(entry.email)) return json({ error: 'email', field: 'email' }, 422);
  const lang = body.lang === 'en' ? 'en' : 'tr';

  const ipHash = await hashIp(request, env, url);
  const now = Date.now();
  // One statement checks the limit and inserts, so two requests at once cannot both slip past it.
  const cols = Object.keys(entry);
  const row = await env.DB
    .prepare(
      `INSERT INTO ${form.table} (${cols.join(', ')}, lang, ip_hash, created_at)
       SELECT ${cols.map(() => '?').join(', ')}, ?, ?, ?
       WHERE (SELECT COUNT(*) FROM ${form.table} WHERE ip_hash = ? AND created_at > ?) < ?
       RETURNING id`,
    )
    .bind(...cols.map((c) => entry[c]), lang, ipHash, now, ipHash, now - HOUR, PER_HOUR_PER_IP)
    .first();
  if (!row) return json({ error: 'rate' }, 429);
  // the hash only serves the hourly limit, so it is wiped once the hour is over
  ctx.waitUntil(env.DB.prepare(`UPDATE ${form.table} SET ip_hash = '' WHERE ip_hash != '' AND created_at <= ?`).bind(now - HOUR).run()
    .catch((err) => console.error('ip hash cleanup failed:', err)));

  if (env.MAILER && env.NOTIFY_FROM && env.NOTIFY_TO) {
    ctx.waitUntil(notify(env, form.table, row.id, entry, lang).catch((err) => console.error('email failed:', err)));
  }
  return json({ ok: true }, 201);
}

function sameOrigin(request, url) {
  const origin = request.headers.get('Origin');
  if (!origin) return true; // non-browser clients; the IP limit still applies
  try { return new URL(origin).host === url.host; } catch { return false; }
}

// Only small JSON bodies. Requiring JSON also stops other sites from posting plain forms here.
async function readJson(request) {
  if (!(request.headers.get('Content-Type') || '').includes('application/json')) return null;
  if (Number(request.headers.get('Content-Length') || 0) > MAX_BODY_BYTES) return null;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return null;
    const body = JSON.parse(raw);
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

// Drops control and bidi characters; single-line fields also lose line breaks.
const INVISIBLE = /[\u0000-\u0008\u000B-\u001F\u007F​-‏‪-‮⁠-⁩﻿]/g;
function clean(value, oneLine) {
  if (typeof value !== 'string') return '';
  let text = value.normalize('NFC').replace(/\r\n?/g, '\n').replace(INVISIBLE, '');
  text = oneLine ? text.replace(/\s+/g, ' ') : text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n');
  return text.trim();
}

// IPv6 users get a whole /64, so only its first half counts as one address.
export function ipBucket(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail = ''] = ip.split('::').map((part) => part.split(':').filter(Boolean));
  const groups = [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail];
  return groups.slice(0, 4).join(':');
}

async function hashIp(request, env, url) {
  // A public salt would let anyone reverse the hashes, so production needs a secret one.
  if (!env.IP_SALT && !LOCAL_HOSTS.has(url.hostname)) throw new ConfigError('IP_SALT secret is not set.');
  const ip = ipBucket(request.headers.get('CF-Connecting-IP') || 'local');
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${env.IP_SALT || 'local-dev'}|${ip}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

const LABELS = {
  suggestions: { subject: (e) => `Öneri: ${e.title}`, rows: [['title', 'Tablo'], ['artist', 'Ressam'], ['reason', 'Neden']] },
  messages: { subject: (e) => `Mesaj: ${e.name}`, rows: [['name', 'Ad'], ['email', 'E-posta'], ['message', 'Mesaj']] },
};

export function buildEmail(table, id, entry, lang) {
  const l = LABELS[table];
  const subject = `Tablonun İçinde · ${l.subject(entry)}`.slice(0, 140);
  const text = [
    ...l.rows.filter(([k]) => entry[k]).map(([k, label]) => `${label}: ${entry[k]}`),
    '',
    `#${id} · ${lang.toUpperCase()}`,
  ].join('\n');
  return { subject, text, replyTo: entry.email };
}

function base64Lines(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/.{1,76}/g, '$&\r\n').trimEnd();
}
const encodeHeader = (s) => `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(s)))}?=`;

export function buildMime({ from, to, subject, text, replyTo, now = new Date() }) {
  return [
    `From: ${encodeHeader('Tablonun İçinde')} <${from}>`,
    `To: ${to}`,
    ...(replyTo ? [`Reply-To: ${replyTo}`] : []), // replyTo passed the EMAIL check, so no line breaks
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${now.toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${from.split('@')[1]}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64Lines(text),
    '',
  ].join('\r\n');
}

async function notify(env, table, id, entry, lang) {
  const raw = buildMime({ from: env.NOTIFY_FROM, to: env.NOTIFY_TO, ...buildEmail(table, id, entry, lang) });
  const { EmailMessage } = await import('cloudflare:email'); // exists only on Workers
  await env.MAILER.send(new EmailMessage(env.NOTIFY_FROM, env.NOTIFY_TO, raw));
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    },
  });
}
