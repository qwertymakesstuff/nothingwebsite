// missing-keys Worker (keys.missing.website): game keys, player libraries and locked game files.
//
//   Players (session cookie, set by /signup or /login):
//     POST /signup {username, password}     POST /login {username, password}     POST /logout
//     GET  /me                              -> { username, library: [{ slug, files }] }
//     POST /redeem {key}                    -> claims the key; the game joins the library for good
//     GET  /download?slug=&name=            -> the file, only for games in your library
//
//   Owner (Authorization: Bearer <GitHub token of OWNER>, the studio's token):
//     GET  /admin/files?slug=               DELETE /admin/files?slug=&name=
//     POST /admin/upload/start {slug, name, label, platform, type}   -> { key, uploadId }
//     PUT  /admin/upload/part?key=&uploadId=&part=   (body: one chunk, 5-90 MB except the last)
//     POST /admin/upload/finish {key, uploadId, parts}               POST /admin/upload/abort {key, uploadId}
//     GET  /admin/keys?slug=                POST /admin/keys {slug, count, note} -> the new keys, shown once
//     POST /admin/keys/revoke {slug, id}
//
// Storage: FILES (R2) holds games/<slug>/<file>. DATA (KV) holds
//   user:<name>              account (PBKDF2 password hash) and library
//   session:<random>         login session (30 days)
//   key:<sha-256 of key>     a key's game and who redeemed it (the key itself is never stored)
//   keyslug:<slug>:<id>      the owner's list of keys for a game (metadata only)
//   rl:<what>:<who>:<hour>   rate-limit counters

const SESSION_DAYS = 30;
const COOKIE = '__Host-missing_session';
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I mix-ups; 32 letters = 5 bits each
const KEY_LENGTH = 20;                                     // 100 random bits: can't be guessed
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
const NAME_RE = /^[a-z0-9_-]{3,24}$/;
const PBKDF2_ITERATIONS = 100000;                          // the most Workers allow

// ---------- helpers ----------
const enc = new TextEncoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
async function sha256(text) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(text))); }
function randomToken(bytes = 32) { return hex(crypto.getRandomValues(new Uint8Array(bytes))); }
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

class Fail extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function allowedOrigins(env) {
  return ['https://missing.website', 'https://www.missing.website', ...String(env.EXTRA_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)];
}
function cors(request, env) {
  const origin = request.headers.get('origin');
  if (!origin || !allowedOrigins(env).includes(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'access-control-allow-headers': 'content-type, authorization',
    'access-control-max-age': '600',
    vary: 'origin'
  };
}
function json(request, env, body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors(request, env), ...extra }
  });
}
async function readJson(request) {
  try { return await request.json(); } catch { throw new Fail(400, 'that request was not valid JSON.'); }
}
function clientIp(request) { return request.headers.get('cf-connecting-ip') || 'local'; }

// Changes that come from a browser must come from the website itself (stops other sites
// from redeeming or logging in on a visitor's behalf).
function checkOrigin(request, env) {
  const origin = request.headers.get('origin');
  if (origin && !allowedOrigins(env).includes(origin)) throw new Fail(403, 'requests have to come from missing.website.');
}

// Counts attempts per hour; KV is eventually consistent, so this is approximate but plenty to
// stop anyone trying keys or passwords in bulk.
async function rateLimit(env, what, who, max) {
  const hour = Math.floor(Date.now() / 3600000);
  const k = `rl:${what}:${who}:${hour}`;
  const n = Number(await env.DATA.get(k)) || 0;
  if (n >= max) throw new Fail(429, 'too many tries. wait an hour and try again.');
  await env.DATA.put(k, String(n + 1), { expirationTtl: 3700 });
}

// ---------- accounts ----------
async function hashPassword(password, saltB64) {
  const salt = saltB64 ? Uint8Array.from(atob(saltB64), c => c.charCodeAt(0)) : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS }, keyMaterial, 256);
  return { salt: b64(salt), hash: b64(bits) };
}

function cookieHeader(value, maxAge) {
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

async function startSession(env, username) {
  const token = randomToken();
  await env.DATA.put(`session:${await sha256(token)}`, username, { expirationTtl: SESSION_DAYS * 86400 });
  return cookieHeader(token, SESSION_DAYS * 86400);
}

function sessionToken(request) {
  const m = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE.replace(/[$]/g, '\\$')}=([a-f0-9]{64})`));
  return m ? m[1] : null;
}

async function currentUser(request, env) {
  const token = sessionToken(request);
  if (!token) return null;
  const name = await env.DATA.get(`session:${await sha256(token)}`);
  if (!name) return null;
  const user = await env.DATA.get(`user:${name}`, 'json');
  return user || null;
}
async function requireUser(request, env) {
  const user = await currentUser(request, env);
  if (!user) throw new Fail(401, 'log in first.');
  return user;
}

function cleanName(v) { return String(v || '').trim().toLowerCase(); }

async function signup(request, env) {
  checkOrigin(request, env);
  await rateLimit(env, 'signup', clientIp(request), 10);
  const body = await readJson(request);
  const username = cleanName(body.username);
  const password = String(body.password || '');
  if (!NAME_RE.test(username)) throw new Fail(400, 'usernames are 3 to 24 letters, numbers, - or _.');
  if (password.length < 8) throw new Fail(400, 'use a password of at least 8 characters.');
  if (password.length > 200) throw new Fail(400, 'that password is too long.');
  if (await env.DATA.get(`user:${username}`)) throw new Fail(409, 'that username is taken.');
  const pw = await hashPassword(password);
  await env.DATA.put(`user:${username}`, JSON.stringify({ username, salt: pw.salt, hash: pw.hash, created: new Date().toISOString(), library: [] }));
  return json(request, env, { ok: true, username, library: [] }, 200, { 'set-cookie': await startSession(env, username) });
}

async function login(request, env) {
  checkOrigin(request, env);
  const body = await readJson(request);
  const username = cleanName(body.username);
  await rateLimit(env, 'login', clientIp(request), 30);
  await rateLimit(env, 'login-user', username || '-', 20);
  const user = await env.DATA.get(`user:${username}`, 'json');
  // hash even when the user doesn't exist, so the answer takes the same time either way
  const pw = await hashPassword(String(body.password || ''), user ? user.salt : undefined);
  if (!user || !safeEqual(pw.hash, user.hash)) throw new Fail(401, 'wrong username or password.');
  return json(request, env, { ok: true, username, library: await libraryOf(env, user) }, 200, { 'set-cookie': await startSession(env, username) });
}

async function logout(request, env) {
  checkOrigin(request, env);
  const token = sessionToken(request);
  if (token) await env.DATA.delete(`session:${await sha256(token)}`);
  return json(request, env, { ok: true }, 200, { 'set-cookie': cookieHeader('x', 0) });
}

async function me(request, env) {
  const user = await currentUser(request, env);
  if (!user) return json(request, env, { ok: true, username: null, library: [] });
  return json(request, env, { ok: true, username: user.username, library: await libraryOf(env, user) });
}

// ---------- files ----------
async function filesOf(env, slug) {
  const out = [];
  let cursor;
  do {
    const page = await env.FILES.list({ prefix: `games/${slug}/`, cursor, include: ['customMetadata', 'httpMetadata'] });
    for (const o of page.objects) {
      const meta = o.customMetadata || {};
      out.push({ name: o.key.slice(`games/${slug}/`.length), size: o.size, uploaded: o.uploaded, label: meta.label || '', platform: meta.platform || 'other' });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}

async function libraryOf(env, user) {
  return Promise.all((user.library || []).map(async entry => ({ ...entry, files: await filesOf(env, entry.slug) })));
}

async function download(request, env, url) {
  const user = await requireUser(request, env);
  const slug = url.searchParams.get('slug') || '';
  const name = url.searchParams.get('name') || '';
  if (!(user.library || []).some(e => e.slug === slug)) throw new Fail(403, "that game isn't in your library.");
  const obj = await env.FILES.get(`games/${slug}/${name}`);
  if (!obj) throw new Fail(404, 'that file is gone. the game may have a newer build in your library.');
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('content-length', String(obj.size));
  headers.set('content-disposition', `attachment; filename="${name.replace(/["\\\r\n]/g, '_')}"`);
  headers.set('cache-control', 'private, no-store');
  headers.set('etag', obj.httpEtag);
  return new Response(obj.body, { headers });
}

// ---------- keys ----------
function normalizeKey(v) { return String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(KEY_LENGTH));
  let raw = '';
  for (const b of bytes) raw += KEY_ALPHABET[b & 31];  // 256 is a multiple of 32, so every letter is equally likely
  return raw.match(/.{5}/g).join('-');
}

async function redeem(request, env) {
  checkOrigin(request, env);
  const user = await requireUser(request, env);
  await rateLimit(env, 'redeem', clientIp(request), 20);
  await rateLimit(env, 'redeem-user', user.username, 20);
  const body = await readJson(request);
  const key = normalizeKey(body.key);
  if (key.length !== KEY_LENGTH) throw new Fail(400, "that doesn't look like a key. keys look like ABCDE-FGHJK-LMNPQ-RSTUV.");
  const hash = await sha256(key);
  const record = await env.DATA.get(`key:${hash}`, 'json');
  if (!record || record.revoked) throw new Fail(404, "that key doesn't work. check it was typed right.");
  if (record.claimedBy && record.claimedBy !== user.username) throw new Fail(409, 'that key has already been redeemed by someone else.');

  if (!record.claimedBy) {
    record.claimedBy = user.username;
    record.claimedAt = new Date().toISOString();
    await env.DATA.put(`key:${hash}`, JSON.stringify(record));
    await env.DATA.put(`keyslug:${record.slug}:${record.id}`, hash, { metadata: listMeta(record) });
  }
  if (!(user.library || []).some(e => e.slug === record.slug)) {
    user.library = [...(user.library || []), { slug: record.slug, added: new Date().toISOString() }];
    await env.DATA.put(`user:${user.username}`, JSON.stringify(user));
  }
  return json(request, env, { ok: true, slug: record.slug, files: await filesOf(env, record.slug), library: await libraryOf(env, user) });
}

function listMeta(r) {
  return { id: r.id, prefix: r.prefix, note: r.note || '', created: r.created, claimedBy: r.claimedBy || '', claimedAt: r.claimedAt || '', revoked: !!r.revoked };
}

// ---------- owner ----------
const ownerCache = new Map(); // sha-256 of token -> time it was checked
async function requireOwner(request, env) {
  const m = (request.headers.get('authorization') || '').match(/^Bearer\s+(\S+)$/);
  if (!m) throw new Fail(401, 'the studio has to send its GitHub token.');
  const id = await sha256(m[1]);
  const seen = ownerCache.get(id);
  if (seen && Date.now() - seen < 5 * 60 * 1000) return;
  await rateLimit(env, 'admin', clientIp(request), 300);
  // GITHUB_API is only ever set when testing the Worker on a computer, to stand in for GitHub
  const res = await fetch(`${env.GITHUB_API || 'https://api.github.com'}/user`, {
    headers: { authorization: `Bearer ${m[1]}`, accept: 'application/vnd.github+json', 'user-agent': 'missing-keys-worker' }
  });
  if (!res.ok) throw new Fail(401, 'GitHub rejected that token.');
  const gh = await res.json();
  if (String(gh.login).toLowerCase() !== String(env.OWNER).toLowerCase()) throw new Fail(403, 'only the site owner can do that.');
  ownerCache.set(id, Date.now());
}

function slugParam(v) {
  const slug = String(v || '');
  if (!SLUG_RE.test(slug)) throw new Fail(400, 'that is not a game address.');
  return slug;
}
function fileName(v) {
  const name = String(v || '').replace(/[\\/]/g, '-').replace(/^\.+/, '').trim().slice(0, 120);
  if (!name) throw new Fail(400, 'that file needs a name.');
  return name;
}

async function admin(request, env, url, path) {
  await requireOwner(request, env);
  const m = request.method;

  if (path === '/admin/files' && m === 'GET') return json(request, env, { ok: true, files: await filesOf(env, slugParam(url.searchParams.get('slug'))) });
  if (path === '/admin/files' && m === 'DELETE') {
    await env.FILES.delete(`games/${slugParam(url.searchParams.get('slug'))}/${fileName(url.searchParams.get('name'))}`);
    return json(request, env, { ok: true });
  }

  if (path === '/admin/upload/start' && m === 'POST') {
    const b = await readJson(request);
    const key = `games/${slugParam(b.slug)}/${fileName(b.name)}`;
    const up = await env.FILES.createMultipartUpload(key, {
      httpMetadata: { contentType: String(b.type || 'application/octet-stream').slice(0, 100) },
      customMetadata: { label: String(b.label || '').slice(0, 60), platform: String(b.platform || 'other').slice(0, 20) }
    });
    return json(request, env, { ok: true, key, uploadId: up.uploadId });
  }
  if (path === '/admin/upload/part' && m === 'PUT') {
    const key = url.searchParams.get('key') || '';
    if (!key.startsWith('games/')) throw new Fail(400, 'bad upload.');
    const part = Number(url.searchParams.get('part'));
    if (!(part >= 1 && part <= 10000)) throw new Fail(400, 'bad part number.');
    const up = env.FILES.resumeMultipartUpload(key, url.searchParams.get('uploadId') || '');
    const done = await up.uploadPart(part, await request.arrayBuffer());
    return json(request, env, { ok: true, partNumber: done.partNumber, etag: done.etag });
  }
  if (path === '/admin/upload/finish' && m === 'POST') {
    const b = await readJson(request);
    if (!String(b.key).startsWith('games/')) throw new Fail(400, 'bad upload.');
    await env.FILES.resumeMultipartUpload(b.key, b.uploadId).complete(b.parts);
    return json(request, env, { ok: true });
  }
  if (path === '/admin/upload/abort' && m === 'POST') {
    const b = await readJson(request);
    if (String(b.key).startsWith('games/')) await env.FILES.resumeMultipartUpload(b.key, b.uploadId).abort().catch(() => {});
    return json(request, env, { ok: true });
  }

  if (path === '/admin/keys' && m === 'GET') {
    const slug = slugParam(url.searchParams.get('slug'));
    const keys = [];
    let cursor;
    do {
      const page = await env.DATA.list({ prefix: `keyslug:${slug}:`, cursor });
      page.keys.forEach(k => k.metadata && keys.push(k.metadata));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    keys.sort((a, b) => String(b.created).localeCompare(String(a.created)));
    return json(request, env, { ok: true, keys });
  }
  if (path === '/admin/keys' && m === 'POST') {
    const b = await readJson(request);
    const slug = slugParam(b.slug);
    const count = Math.floor(Number(b.count));
    if (!(count >= 1 && count <= 200)) throw new Fail(400, 'make between 1 and 200 keys at a time.');
    const note = String(b.note || '').slice(0, 80);
    const created = new Date().toISOString();
    const keys = [];
    for (let i = 0; i < count; i++) {
      const key = newKey();
      const hash = await sha256(normalizeKey(key));
      const record = { id: randomToken(8), slug, prefix: key.slice(0, 5), note, created };
      await env.DATA.put(`key:${hash}`, JSON.stringify(record));
      await env.DATA.put(`keyslug:${slug}:${record.id}`, hash, { metadata: listMeta(record) });
      keys.push(key);
    }
    return json(request, env, { ok: true, keys });
  }
  if (path === '/admin/keys/revoke' && m === 'POST') {
    const b = await readJson(request);
    const slug = slugParam(b.slug);
    const listKey = `keyslug:${slug}:${String(b.id || '').replace(/[^a-f0-9]/g, '')}`;
    const hash = await env.DATA.get(listKey);
    if (!hash) throw new Fail(404, 'no such key.');
    const record = await env.DATA.get(`key:${hash}`, 'json');
    record.revoked = true;
    await env.DATA.put(`key:${hash}`, JSON.stringify(record));
    await env.DATA.put(listKey, hash, { metadata: listMeta(record) });
    // a revoked key also takes the game back out of the library it went into
    if (record.claimedBy) {
      const user = await env.DATA.get(`user:${record.claimedBy}`, 'json');
      if (user) {
        user.library = (user.library || []).filter(e => e.slug !== slug);
        await env.DATA.put(`user:${user.username}`, JSON.stringify(user));
      }
    }
    return json(request, env, { ok: true });
  }
  throw new Fail(404, 'no such thing.');
}

// ---------- router ----------
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(request, env) });
    try {
      if (path === '/') return json(request, env, { ok: true, service: 'missing.website keys' });
      if (path === '/signup' && request.method === 'POST') return await signup(request, env);
      if (path === '/login' && request.method === 'POST') return await login(request, env);
      if (path === '/logout' && request.method === 'POST') return await logout(request, env);
      if (path === '/me' && request.method === 'GET') return await me(request, env);
      if (path === '/redeem' && request.method === 'POST') return await redeem(request, env);
      if (path === '/download' && request.method === 'GET') return await download(request, env, url);
      if (path.startsWith('/admin/')) return await admin(request, env, url, path);
      throw new Fail(404, 'no such thing.');
    } catch (e) {
      if (e instanceof Fail) {
        // a failed download is a page the person lands on, so answer in words rather than JSON
        if (path === '/download') return new Response(`${e.message}\n\ngo back to https://missing.website/made/library.html`, { status: e.status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
        return json(request, env, { ok: false, message: e.message }, e.status);
      }
      console.error(e);
      return json(request, env, { ok: false, message: 'something went wrong on the key server.' }, 500);
    }
  }
};
