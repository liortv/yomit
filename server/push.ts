// @ts-nocheck
/* The function "yomit-push" on Supabase. It sends the notices that wait in the queue of the database (yomit.pushes) to the phones.
   It is pasted in the dashboard under Edge Functions, and the check of the JWT stays on: the database shows a pass that is kept only there (yomit.push_pass).
   Whoever calls it from outside gets only "ok" and can change nothing: what is sent, and to whom, is decided in the database alone.
   There is no key in this file. The pair of keys is made on the first run and kept only in the database. */
import postgres from 'npm:postgres@3';

const SITE = 'https://liortv.github.io/yomit/';

/* ---------- the encryption of Web Push (RFC 8291, RFC 8188, RFC 8292) ---------- */
const bytesOf = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const textOf = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const utf8 = (s) => new TextEncoder().encode(s);
const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };
const CURVE = { name: 'ECDH', namedCurve: 'P-256' }, SIGN = { name: 'ECDSA', namedCurve: 'P-256' };

async function hkdf(salt, secret, info, size) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, size * 8));
}
async function newKeys() {
  const pair = await crypto.subtle.generateKey(SIGN, true, ['sign', 'verify']);
  const { kty, crv, x, y, d } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { public: textOf(await crypto.subtle.exportKey('raw', pair.publicKey)), private: { kty, crv, x, y, d } };
}
/* Proves to the service of the phone that the notice comes from yomit. Good for 12 hours, and only for that service. */
async function ticket(endpoint, key, now = Date.now()) {
  const sign = await crypto.subtle.importKey('jwk', key.private, SIGN, false, ['sign']);
  const text = `${textOf(utf8('{"typ":"JWT","alg":"ES256"}'))}.${textOf(utf8(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: SITE })))}`;
  return `vapid t=${text}.${textOf(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, sign, utf8(text)))}, k=${key.public}`;
}
/* Only the phone can open it: the service that carries it sees nothing but noise. own and salt are given only by the test. */
async function seal(text, to, own, salt = crypto.getRandomValues(new Uint8Array(16))) {
  own ||= await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
  const there = bytesOf(to.p256dh), here = new Uint8Array(await crypto.subtle.exportKey('raw', own.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', there, CURVE, false, []) }, own.privateKey, 256));
  const secret = await hkdf(bytesOf(to.auth), shared, join(utf8('WebPush: info\0'), there, here), 32);
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, secret, utf8('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const nonce = await hkdf(salt, secret, utf8('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, join(utf8(text), Uint8Array.of(2))));
  return join(salt, Uint8Array.of(0, 0, 16, 0, here.length), here, body);
}

/* ---------- the work ---------- */
async function send(key, to, text) {
  const r = await fetch(to.endpoint, { method: 'POST', headers: { Authorization: await ticket(to.endpoint, key), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '43200', Urgency: 'high' }, body: await seal(text, to), signal: AbortSignal.timeout(10000) });
  await r.body?.cancel();
  return r.status;
}
async function siteOpens() {
  try { const r = await fetch(`${SITE}?t=${Date.now()}`, { signal: AbortSignal.timeout(10000) }); return r.ok && (await r.text()).includes('app.js'); } catch { return false; }
}
async function work(sql, site) {
  if (site) await sql`select yomit.site_seen(${await siteOpens()})`;
  let [{ got }] = await sql`select yomit.push_take() as got`;
  if (!got.key) {
    const made = await newKeys();
    await sql`select yomit.push_key_make(${made.public}, ${sql.json(made.private)})`;
  }
  /* Two rounds at most, so a notice that was written meanwhile goes out too. */
  for (let round = 0; round < 2 && got.key && got.jobs.length; round++) {
    await Promise.all(got.jobs.flatMap((job) => job.to.map(async (to) => {
      let status = 0;
      try { status = await send(got.key, to, JSON.stringify({ title: job.title, body: job.body, id: job.id })); } catch { /* the service did not answer */ }
      /* The phone took back the permission, or the app was deleted from it. */
      if (status === 404 || status === 410) await sql`select yomit.push_gone(${to.device}, ${to.endpoint})`;
      else if (status < 200 || status > 299) console.error('push', status); /* no address and no text in the log */
    })));
    [{ got }] = await sql`select yomit.push_take() as got`;
  }
}

Deno.serve(async (req) => {
  let site = false;
  try { site = (await req.json())?.site === true; } catch { /* then only the queue */ }
  const sql = postgres(Deno.env.get('SUPABASE_DB_URL'), { prepare: false, max: 3 });
  try { await work(sql, site); } catch (e) { console.error('yomit-push', e?.name || 'error', e?.code || ''); } finally { await sql.end({ timeout: 5 }); }
  return new Response('ok');
});
