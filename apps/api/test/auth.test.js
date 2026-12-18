import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { newDb } from './helpers.js';
import { migrate } from '../src/migrate.js';
import { createApp } from '../src/app.js';
import { parseIdentifier, passwordProblem, createThrottle } from '../src/auth.js';

let server, base, db;
const mails = [];
const mailer = { configured: false, send: async (to, subject, text) => { mails.push({ to, subject, text }); return { delivered: false }; } };
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' };
const CLIENT = 'test-client.apps.googleusercontent.com';
const idToken = (claims, key = privateKey, kid = 'k1') => {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = { iss: 'https://accounts.google.com', aud: CLIENT, exp: Math.floor(Date.now() / 1000) + 600, email_verified: true, ...claims };
  const head = `${b({ alg: 'RS256', kid })}.${b(body)}`;
  return `${head}.${crypto.sign('RSA-SHA256', Buffer.from(head), key).toString('base64url')}`;
};

before(async () => {
  db = await newDb(); await migrate(db);
  await db.exec(`INSERT INTO subjects (id, slug, name, position) VALUES (1,'polity','Polity',0)`);
  await db.exec(`INSERT INTO topics (id, subject_id, name, origin) VALUES (1,1,'Preamble','t')`);
  await db.exec(`INSERT INTO questions (id, subject_id, topic_id, stem, kind, payload, options, answer, accepted, source_hash, origin) VALUES (1,1,1,'Q1','plain','{}','["a","b","c","d"]',0,'[]','h1','t')`);
  await db.exec(`INSERT INTO attempts (user_id, question_id, selected, is_correct) VALUES (1,1,0,1)`);   // progress from the old single-user days
  server = createApp(db, { config: { googleClientId: CLIENT, exposeDevCodes: false }, mailer, fetchKeys: async () => [jwk] }).listen(0);
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

const jar = () => { let c = ''; return { set(r) { for (const x of r.headers.getSetCookie()) c = x.startsWith('ps_session=;') || /Max-Age=0/.test(x) ? '' : x.split(';')[0]; }, get: () => c }; };
async function call(path, { method = 'GET', body, cookies } = {}) {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(cookies?.get() ? { cookie: cookies.get() } : {}) }, body: body ? JSON.stringify(body) : undefined });
  cookies?.set(r);
  return { status: r.status, body: await r.json().catch(() => ({})), headers: r.headers };
}
const signup = (over = {}, cookies) => call('/api/auth/signup', { method: 'POST', cookies, body: { name: 'Apurv', identifier: 'apurv@example.com', password: 'Prelims2027', acceptTerms: true, ...over } });
const codeFrom = () => mails.at(-1).text.match(/\b(\d{6})\b/)[1];

test('identifier parsing: email, Indian mobile in any common format, and rejects', () => {
  assert.deepEqual(parseIdentifier(' Apurv@Example.COM '), { type: 'email', value: 'apurv@example.com' });
  for (const m of ['9876543210', '+91 98765 43210', '91-9876543210', '09876543210', '(98765) 43210']) assert.deepEqual(parseIdentifier(m), { type: 'mobile', value: '9876543210' }, m);
  for (const bad of ['', 'abc', '12345', '5876543210', 'a@b', 'a b@c.com', '98765432101234']) assert.equal(parseIdentifier(bad), null, bad);
});
test('password rules', () => {
  assert.match(passwordProblem('short1'), /8 characters/);
  assert.match(passwordProblem('onlyletters'), /letter and one number/);
  assert.match(passwordProblem('Password123'), /common/);
  assert.equal(passwordProblem('Prelims2027'), null);
});
test('throttle locks after 5 failures and expires', () => {
  let t = 0; const th = createThrottle({ now: () => t });
  for (let i = 0; i < 4; i++) th.fail('k');
  assert.equal(th.check('k'), 0); th.fail('k');
  assert.equal(th.check('k'), 15); t += 16 * 60000; assert.equal(th.check('k'), 0);
});

test('the API needs a login; health and auth routes do not', async () => {
  assert.equal((await call('/api/subjects')).status, 401);
  assert.equal((await call('/api/profile')).status, 401);
  assert.equal((await call('/api/health')).status, 200);
  assert.equal((await call('/api/auth/me')).status, 401);
  assert.equal((await call('/api/auth/config')).body.googleClientId, CLIENT);
});

test('sign up with email: validation, session cookie, no password in responses, duplicate rejected', async () => {
  for (const [over, status] of [[{ identifier: 'nope' }, 400], [{ password: 'short' }, 400], [{ name: ' ' }, 400], [{ acceptTerms: false }, 400]])
    assert.equal((await signup(over)).status, status, JSON.stringify(over));
  const c = jar();
  const r = await signup({}, c);
  assert.equal(r.status, 201); assert.equal(r.body.isNew, true);
  assert.equal(r.body.user.email, 'apurv@example.com'); assert.equal(r.body.user.emailVerified, false);
  assert.ok(!JSON.stringify(r.body).includes('Prelims2027') && !JSON.stringify(r.body).includes('scrypt'));
  const sc = r.headers.getSetCookie()[0];
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Lax/); assert.match(sc, /Max-Age=2592000/);
  assert.equal(r.body.verify.sent, true); assert.equal(r.body.verify.devCode, undefined, 'codes are not returned to the browser when dev codes are off');
  assert.equal((await call('/api/auth/me', { cookies: c })).body.user.name, 'Apurv');
  assert.equal((await call('/api/subjects', { cookies: c })).status, 200);
  const dup = await signup({ name: 'Someone' });
  assert.equal(dup.status, 409); assert.match(dup.body.message, /Log in instead/);
  assert.equal((await db.prepare('SELECT password_hash FROM users WHERE email = ?').get('apurv@example.com')).password_hash.startsWith('scrypt$'), true);
});

test('the first account adopts the old local progress; the next account starts empty and cannot see it', async () => {
  const first = jar(); await call('/api/auth/login', { method: 'POST', cookies: first, body: { identifier: 'apurv@example.com', password: 'Prelims2027' } });
  assert.equal((await call('/api/stats', { cookies: first })).body.attempted, 1);
  assert.equal((await call('/api/auth/me', { cookies: first })).body.user.id, 1);
  const second = jar();
  const r = await signup({ name: 'Riya', identifier: '98765 43210', password: 'Mains2027x' }, second);
  assert.equal(r.status, 201); assert.notEqual(r.body.user.id, 1);
  assert.equal(r.body.user.mobile, '9876543210'); assert.equal(r.body.verify.reason, 'sms_not_configured');
  assert.equal((await call('/api/stats', { cookies: second })).body.attempted, 0);
  await call('/api/attempts', { method: 'POST', cookies: second, body: { questionId: 1, selected: 1 } });
  assert.equal((await call('/api/stats', { cookies: second })).body.attempted, 1);
  assert.equal((await call('/api/stats', { cookies: first })).body.correct, 1, 'the first user is unaffected');
  assert.equal((await call('/api/notebook', { cookies: first })).body.total, 0);
  assert.equal((await call('/api/notebook', { cookies: second })).body.total, 1);
});

test('login: mobile in a different format, generic failure message, remember-me cookie, logout', async () => {
  const c = jar();
  const ok = await call('/api/auth/login', { method: 'POST', cookies: c, body: { identifier: '+91 98765-43210', password: 'Mains2027x' } });
  assert.equal(ok.status, 200);
  assert.doesNotMatch(ok.headers.getSetCookie()[0], /Max-Age/, 'no remember-me => session cookie');
  const wrong = await call('/api/auth/login', { method: 'POST', body: { identifier: '9876543210', password: 'nope-nope-1' } });
  const unknown = await call('/api/auth/login', { method: 'POST', body: { identifier: 'ghost@example.com', password: 'nope-nope-1' } });
  assert.equal(wrong.status, 401); assert.equal(unknown.status, 401); assert.equal(wrong.body.message, unknown.body.message);
  const rem = await call('/api/auth/login', { method: 'POST', cookies: jar(), body: { identifier: '9876543210', password: 'Mains2027x', remember: true } });
  assert.match(rem.headers.getSetCookie()[0], /Max-Age=2592000/);
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { identifier: 'bad', password: 'x' } })).status, 400);
  const stale = c.get();
  await call('/api/auth/logout', { method: 'POST', cookies: c });
  assert.equal((await call('/api/auth/me', { cookies: { get: () => stale, set() { } } })).status, 401, 'the old cookie no longer works');
});

test('five wrong passwords lock the account for a while, even for the right password', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await call('/api/auth/login', { method: 'POST', body: { identifier: 'lock@example.com', password: 'wrong-pass-1' } })).status, 401);
  await signup({ identifier: 'lock@example.com', name: 'L', password: 'Correct2027' });
  const r = await call('/api/auth/login', { method: 'POST', body: { identifier: 'lock@example.com', password: 'Correct2027' } });
  assert.equal(r.status, 429); assert.match(r.body.message, /15 minutes/);
});

test('email verification: wrong code, right code, resend cooldown', async () => {
  const c = jar();
  await signup({ identifier: 'verify@example.com', name: 'V' }, c);
  assert.equal(mails.at(-1).to, 'verify@example.com');
  const code = codeFrom();
  assert.equal((await call('/api/auth/verify', { method: 'POST', cookies: c, body: { code: code === '000000' ? '111111' : '000000' } })).status, 400);
  assert.equal((await call('/api/auth/resend', { method: 'POST', cookies: c })).status, 429);
  assert.equal((await call('/api/auth/verify', { method: 'POST', cookies: c, body: { code } })).status, 200);
  assert.equal((await call('/api/auth/me', { cookies: c })).body.user.emailVerified, true);
  assert.equal((await call('/api/auth/verify', { method: 'POST', cookies: c, body: { code } })).status, 400, 'a code works once');
});

test('forgot / reset password: no account enumeration, code resets, other sessions are signed out', async () => {
  const c = jar();
  await signup({ identifier: 'reset@example.com', name: 'R', password: 'OldPass2027' }, c);
  const before = mails.length;
  const ghost = await call('/api/auth/forgot', { method: 'POST', body: { identifier: 'nobody@example.com' } });
  assert.equal(ghost.status, 200); assert.equal(mails.length, before, 'nothing is sent for unknown accounts');
  assert.equal((await call('/api/auth/forgot', { method: 'POST', body: { identifier: '9123456780' } })).body.channel, 'mobile');
  const real = await call('/api/auth/forgot', { method: 'POST', body: { identifier: 'reset@example.com' } });
  assert.equal(real.body.message, ghost.body.message); assert.equal(mails.length, before + 1);
  const code = codeFrom();
  assert.equal((await call('/api/auth/reset', { method: 'POST', body: { identifier: 'reset@example.com', code: '999999', password: 'NewPass2027' } })).status, 400);
  assert.equal((await call('/api/auth/reset', { method: 'POST', body: { identifier: 'reset@example.com', code, password: 'weak' } })).status, 400);
  assert.equal((await call('/api/auth/reset', { method: 'POST', body: { identifier: 'reset@example.com', code, password: 'NewPass2027' } })).status, 200);
  assert.equal((await call('/api/auth/me', { cookies: c })).status, 401, 'old session is gone');
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { identifier: 'reset@example.com', password: 'OldPass2027' } })).status, 401);
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { identifier: 'reset@example.com', password: 'NewPass2027' } })).status, 200);
});

test('Google: new account, repeat login, and rejected tokens', async () => {
  const c = jar();
  const r = await call('/api/auth/google', { method: 'POST', cookies: c, body: { credential: idToken({ sub: 'g-1', email: 'new.user@gmail.com', name: 'New User', picture: 'https://lh3.googleusercontent.com/a/x' }) } });
  assert.equal(r.status, 200); assert.equal(r.body.isNew, true);
  assert.equal(r.body.user.google, true); assert.equal(r.body.user.emailVerified, true); assert.equal(r.body.user.hasPassword, false);
  const saved = await db.prepare('SELECT email, google_id, email_verified, password_hash, avatar_url FROM users WHERE id = ?').get(r.body.user.id);
  assert.equal(saved.email, 'new.user@gmail.com');
  assert.equal(saved.google_id, 'g-1');
  assert.equal(saved.email_verified, 1);
  assert.equal(saved.password_hash, null);
  assert.equal(saved.avatar_url, 'https://lh3.googleusercontent.com/a/x');
  assert.equal((await call('/api/profile', { cookies: c })).body.avatarUrl, 'https://lh3.googleusercontent.com/a/x');
  const again = await call('/api/auth/google', { method: 'POST', cookies: jar(), body: { credential: idToken({ sub: 'g-1', email: 'new.user@gmail.com' }) } });
  assert.equal(again.body.isNew, false); assert.equal(again.body.user.id, r.body.user.id);
  const forged = idToken({ sub: 'g-2', email: 'x@gmail.com' }, other.privateKey);
  const wrongAud = idToken({ sub: 'g-2', email: 'x@gmail.com', aud: 'someone-else' });
  const expired = idToken({ sub: 'g-2', email: 'x@gmail.com', exp: Math.floor(Date.now() / 1000) - 10 });
  const unverified = idToken({ sub: 'g-2', email: 'x@gmail.com', email_verified: false });
  for (const [name, credential] of [['forged signature', forged], ['wrong audience', wrongAud], ['expired', expired], ['email not verified', unverified], ['garbage', 'abc']])
    assert.equal((await call('/api/auth/google', { method: 'POST', body: { credential } })).status, 401, name);
});

test('Google meets an existing email account: verified accounts link; unverified ones lose their password', async () => {
  // verified email account keeps its password after linking
  const a = jar(); await signup({ identifier: 'linked@gmail.com', name: 'A', password: 'Linked2027x' }, a);
  await call('/api/auth/verify', { method: 'POST', cookies: a, body: { code: codeFrom() } });
  const g1 = await call('/api/auth/google', { method: 'POST', body: { credential: idToken({ sub: 'g-link', email: 'linked@gmail.com' }) } });
  assert.equal(g1.body.isNew, false); assert.equal(g1.body.user.hasPassword, true);
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { identifier: 'linked@gmail.com', password: 'Linked2027x' } })).status, 200);
  // an attacker pre-registered the victim's address and never verified it
  const evil = jar(); await signup({ identifier: 'victim@gmail.com', name: 'Evil', password: 'Attacker2027' }, evil);
  const g2 = await call('/api/auth/google', { method: 'POST', body: { credential: idToken({ sub: 'g-victim', email: 'victim@gmail.com', name: 'Victim' }) } });
  assert.equal(g2.status, 200); assert.equal(g2.body.user.emailVerified, true); assert.equal(g2.body.user.hasPassword, false);
  assert.equal((await call('/api/auth/me', { cookies: evil })).status, 401, 'the attacker session is revoked');
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { identifier: 'victim@gmail.com', password: 'Attacker2027' } })).status, 401);
});

test('Google is refused when the server has no client ID', async () => {
  const s2 = createApp(db, { config: {}, mailer }).listen(0);
  const r = await fetch(`http://localhost:${s2.address().port}/api/auth/google`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"credential":"x"}' });
  assert.equal(r.status, 503); s2.close();
});

test('profile: taken usernames are refused', async () => {
  const c = jar(); await call('/api/auth/login', { method: 'POST', cookies: c, body: { identifier: 'lock@example.com', password: 'Correct2027' } }).catch(() => { });
  const d = jar(); await signup({ identifier: 'user.two@example.com', name: 'Two' }, d);
  const taken = (await db.prepare('SELECT username FROM users WHERE email = ?').get('apurv@example.com')).username;
  const r = await call('/api/profile', { method: 'PUT', cookies: d, body: { name: 'Two', username: taken.toUpperCase() } });
  assert.equal(r.status, 409);
});

test('dev mode can hand the code back to the browser (for local testing without an email provider)', async () => {
  const s2 = createApp(db, { config: { exposeDevCodes: true }, mailer }).listen(0);
  const r = await fetch(`http://localhost:${s2.address().port}/api/auth/signup`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Dev', identifier: 'dev@example.com', password: 'DevPass2027', acceptTerms: true })
  });
  const b = await r.json();
  assert.match(b.verify.devCode, /^\d{6}$/); assert.equal(b.verify.devCode, mails.at(-1).text.match(/\b(\d{6})\b/)[1]); s2.close();
});

test('delete account removes the user, their data and their sessions', async () => {
  const c = jar();
  const s = await signup({ name: 'Leaving', identifier: 'leaving@example.com', password: 'Prelims2027' }, c);
  assert.equal(s.status, 201);
  const uid = s.body.user.id;
  await db.prepare('INSERT INTO attempts (user_id, question_id, selected, is_correct) VALUES (?,1,0,1)').run(uid);
  await db.prepare('INSERT INTO bookmarks (user_id, question_id) VALUES (?,1)').run(uid);
  await db.prepare("INSERT INTO notes (user_id, question_id, body) VALUES (?,1,'n')").run(uid);
  await db.prepare('INSERT INTO follows (follower_id, followee_id) VALUES (?,1)').run(uid);
  const other = jar(); await call('/api/auth/login', { method: 'POST', cookies: other, body: { identifier: 'leaving@example.com', password: 'Prelims2027' } });

  assert.equal((await call('/api/auth/delete-account', { method: 'POST', cookies: c, body: { password: 'Prelims2027' } })).status, 400);   // no DELETE typed
  assert.equal((await call('/api/auth/delete-account', { method: 'POST', cookies: c, body: { password: 'wrong-one-123', confirm: 'DELETE' } })).status, 401);
  assert.equal((await call('/api/auth/delete-account', { method: 'POST', body: { confirm: 'DELETE' } })).status, 401);                  // not logged in
  const ok = await call('/api/auth/delete-account', { method: 'POST', cookies: c, body: { password: 'Prelims2027', confirm: 'DELETE' } });
  assert.equal(ok.status, 200);

  assert.equal((await call('/api/auth/me', { cookies: other })).body.user ?? null, null);   // signed out on every device
  for (const t of ['users WHERE id', 'attempts WHERE user_id', 'bookmarks WHERE user_id', 'notes WHERE user_id', 'sessions WHERE user_id', 'follows WHERE follower_id'])
    assert.equal((await db.prepare(`SELECT COUNT(*) n FROM ${t} = ?`).get(uid)).n, 0, t);
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { identifier: 'leaving@example.com', password: 'Prelims2027' } })).status, 401);
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM attempts WHERE user_id = 1').get()).n, 1);   // other people's data stays
});
