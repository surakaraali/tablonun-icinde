import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker, { buildEmail, buildMime, ipBucket } from '../src/worker.js';

// D1 stand-in on a real in-memory SQLite, so the limit-and-insert query really runs.
function env(extra = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
  return {
    db,
    IP_SALT: 'test',
    DB: { prepare: (sql) => ({ bind: (...args) => ({ first: async () => db.prepare(sql).get(...args) ?? null, run: async () => db.prepare(sql).run(...args) }) }) },
    ...extra,
  };
}

const waits = [];
const ctx = { waitUntil: (p) => waits.push(p) };
const post = (e, path, body, { ip = '88.230.1.2', origin = 'https://site.test', type = 'application/json' } = {}) =>
  worker.fetch(new Request(`https://site.test${path}`, {
    method: 'POST',
    headers: { 'Content-Type': type, 'CF-Connecting-IP': ip, Origin: origin },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }), e, ctx);
const count = (e, table) => e.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
const message = { name: 'Ada', email: 'ada@example.com', message: 'Merhaba, bir sorum var.' };

test('a suggestion is cleaned and stored', async () => {
  const e = env();
  const res = await post(e, '/api/suggestions', { title: '  Las‮  Meninas\n', artist: 'Velázquez', lang: 'en' });
  assert.equal(res.status, 201);
  assert.deepEqual({ ...e.db.prepare('SELECT title, artist, reason, lang FROM suggestions').get() },
    { title: 'Las Meninas', artist: 'Velázquez', reason: '', lang: 'en' });
});

test('missing or wrong fields are refused with the code the page shows', async () => {
  const e = env();
  assert.deepEqual(await (await post(e, '/api/suggestions', { title: ' ' })).json(), { error: 'missing', field: 'title' });
  assert.deepEqual(await (await post(e, '/api/messages', { ...message, email: 'ada@example' })).json(), { error: 'email', field: 'email' });
  assert.deepEqual(await (await post(e, '/api/messages', { ...message, email: 'a@b.co\r\nBcc: x@y.z' })).json(), { error: 'email', field: 'email' });
  assert.equal((await post(e, '/api/messages', { ...message, message: 'x'.repeat(3001) })).status, 422);
  assert.equal(count(e, 'messages'), 0);
});

test('the honeypot answers ok and stores nothing', async () => {
  const e = env();
  assert.equal((await post(e, '/api/messages', { ...message, website: 'http://spam' })).status, 200);
  assert.equal(count(e, 'messages'), 0);
});

test('one address may send five of each form an hour', async () => {
  const e = env();
  for (let i = 0; i < 5; i++) assert.equal((await post(e, '/api/messages', message)).status, 201);
  assert.deepEqual(await (await post(e, '/api/messages', message)).json(), { error: 'rate' });
  assert.equal((await post(e, '/api/suggestions', { title: 'Guernica' })).status, 201); // other form has its own count
  assert.equal((await post(e, '/api/messages', message, { ip: '88.230.1.3' })).status, 201);
  assert.equal(count(e, 'messages'), 6);
});

test('requests from other sites or without JSON are refused', async () => {
  const e = env();
  assert.equal((await post(e, '/api/messages', message, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await post(e, '/api/messages', 'name=a', { type: 'application/x-www-form-urlencoded' })).status, 400);
  assert.equal((await post(e, '/api/messages', 'x'.repeat(9000))).status, 400);
  assert.equal(count(e, 'messages'), 0);
});

test('production without the IP salt is refused instead of hashing with a public one', async (t) => {
  t.mock.method(console, 'error', () => {});
  assert.equal((await post(env({ IP_SALT: undefined }), '/api/messages', message)).status, 503);
});

test('one IPv6 /64 counts as one address', () => {
  assert.equal(ipBucket('2a02:ff0:1:2::a'), ipBucket('2a02:ff0:1:2:aaaa:bbbb:cccc:dddd'));
  assert.notEqual(ipBucket('2a02:ff0:1:2::a'), ipBucket('2a02:ff0:1:3::a'));
  assert.equal(ipBucket('88.230.1.2'), '88.230.1.2');
});

test('a message email can be answered with Reply', () => {
  const mail = buildEmail('messages', 7, message, 'tr');
  const raw = buildMime({ from: 'tablo@site.test', to: 'me@site.test', ...mail });
  assert.match(raw, /^Reply-To: ada@example\.com\r$/m);
  assert.match(raw, /^Subject: =\?UTF-8\?B\?/m);
  const body = raw.split('\r\n\r\n')[1].replace(/\r\n/g, '');
  assert.match(Buffer.from(body, 'base64').toString('utf8'), /Mesaj: Merhaba, bir sorum var\.\n\n#7 · TR/);
});

test('everything outside /api/ is the static site', async () => {
  const res = await worker.fetch(new Request('https://site.test/en/'), { ASSETS: { fetch: async () => new Response('page') } }, ctx);
  assert.equal(await res.text(), 'page');
});

test('only the two form names reach a form, not names every object has', async () => {
  const e = env();
  for (const name of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
    assert.equal((await post(e, `/api/${name}`, message)).status, 404, name);
  }
});

test('an apostrophe before the @ and a long message of curly quotes both get through', async () => {
  const e = env();
  assert.equal((await post(e, '/api/messages', { ...message, email: "o'brien@example.com" })).status, 201);
  assert.equal((await post(e, '/api/messages', { ...message, message: '“'.repeat(2900) })).status, 201);
});

test('the ip hash is blanked once its hour is over', async () => {
  const e = env();
  e.db.prepare("INSERT INTO messages (name, email, message, lang, ip_hash, created_at) VALUES ('Old', 'o@e.com', 'Eski mesaj', 'tr', 'abc', ?)").run(Date.now() - 2 * 3_600_000);
  waits.length = 0;
  assert.equal((await post(e, '/api/messages', message)).status, 201);
  await Promise.all(waits);
  const rows = e.db.prepare('SELECT name, ip_hash FROM messages ORDER BY id').all();
  assert.equal(rows[0].ip_hash, '');
  assert.notEqual(rows[1].ip_hash, '');
});
