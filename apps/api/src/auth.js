import { RESERVED } from './profile.js';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { createMailer, codeEmailHtml } from './mailer.js';
import { roleOf, adminList } from './forum.js';

const scrypt = promisify(crypto.scrypt);
export const COOKIE = 'ps_session';
const DAY = 864e5;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

// ------------------------------------------------------------------ identifiers and passwords
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** "a@b.com" | "+91 98765-43210" | "09876543210" -> { type, value } or null */
export function parseIdentifier(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  if (s.includes('@')) return EMAIL_RE.test(s) && s.length <= 254 ? { type: 'email', value: s.toLowerCase() } : null;
  let d = s.replace(/[\s\-().]/g, '');
  if (!/^\+?\d+$/.test(d)) return null;
  d = d.replace(/^\+/, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? { type: 'mobile', value: d } : null;
}

const COMMON = new Set(['password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwerty123', 'qwertyuiop', 'iloveyou1',
  'admin123', 'welcome1', 'welcome123', 'letmein123', 'abc12345', 'india123', 'india@123', 'password@123', 'pass1234', 'upsc2027', 'upsc1234']);
export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Use at least 8 characters.';
  if (pw.length > 128) return 'Use at most 128 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Use at least one letter and one number.';
  if (COMMON.has(pw.toLowerCase())) return 'That password is too common. Choose another.';
  return null;
}
export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('base64')}$${key.toString('base64')}`;
}
const DUMMY = hashPassword('not-a-real-password-0');
export async function checkPassword(pw, stored) {
  if (!stored) { await (await DUMMY, scrypt(pw, 'x', 64)); return false; }   // equalise timing for unknown accounts
  const [, N, r, p, salt, hash] = stored.split('$');
  const key = await scrypt(pw, Buffer.from(salt, 'base64'), 64, { N: +N, r: +r, p: +p });
  const want = Buffer.from(hash, 'base64');
  return key.length === want.length && crypto.timingSafeEqual(key, want);
}

// ------------------------------------------------------------------ cookies and sessions
function readCookie(req, name) {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}
const isSecure = (req) => req.secure || req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production';
function setSessionCookie(req, res, token, persistent) {
  res.append('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${persistent ? `; Max-Age=${30 * 86400}` : ''}${isSecure(req) ? '; Secure' : ''}`);
}
const clearSessionCookie = (req, res) => res.append('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isSecure(req) ? '; Secure' : ''}`);

// ------------------------------------------------------------------ failed-attempt throttle (per identifier, in memory)
export function createThrottle({ max = 5, windowMs = 15 * 60 * 1000, now = Date.now } = {}) {
  const m = new Map();
  return {
    check(key) { const e = m.get(key); if (e && e.until > now()) return Math.ceil((e.until - now()) / 60000); return 0; },
    fail(key) { const e = m.get(key) ?? { n: 0, until: 0 }; if (e.until && e.until <= now()) { e.n = 0; e.until = 0; } e.n++; if (e.n >= max) e.until = now() + windowMs; m.set(key, e); },
    clear(key) { m.delete(key); },
  };
}

// ------------------------------------------------------------------ Google ID token verification
export function createKeyFetcher(url = 'https://www.googleapis.com/oauth2/v3/certs') {
  let cache = { at: 0, keys: [] };
  return async () => {
    if (Date.now() - cache.at > 3600e3 || !cache.keys.length) {
      const r = await fetch(url);
      if (!r.ok) throw new Error('could not fetch Google keys');
      cache = { at: Date.now(), keys: (await r.json()).keys ?? [] };
    }
    return cache.keys;
  };
}
export async function verifyGoogleIdToken(credential, { clientId, getKeys, now = Date.now }) {
  const parts = String(credential ?? '').split('.');
  if (parts.length !== 3) throw new Error('malformed token');
  const [h, p, sig] = parts;
  const header = JSON.parse(Buffer.from(h, 'base64url').toString());
  if (header.alg !== 'RS256') throw new Error('unsupported algorithm');
  const jwk = (await getKeys()).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('unknown signing key');
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(sig, 'base64url'));
  if (!ok) throw new Error('bad signature');
  const c = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(c.iss)) throw new Error('wrong issuer');
  if (c.aud !== clientId) throw new Error('wrong audience');
  if (!(c.exp * 1000 > now())) throw new Error('token expired');
  if (!c.sub || !c.email || c.email_verified !== true) throw new Error('email not verified by Google');
  return { sub: c.sub, email: String(c.email).toLowerCase(), name: c.name || '', picture: c.picture || '' };
}

// ------------------------------------------------------------------ module
export function mountAuth(app, db, { singleUser = false, config = {}, mailer = createMailer({ smtpUrl: config.smtpUrl, host: config.smtpHost, port: config.smtpPort, user: config.smtpUser, pass: config.smtpPass, from: config.mailFrom }), fetchKeys = createKeyFetcher() } = {}) {
  const q = (sql) => db.prepare(sql);
  const throttle = createThrottle();
  const exposeCodes = config.exposeDevCodes ?? (process.env.NODE_ENV !== 'production' && !mailer.configured);
  const nowSql = () => new Date().toISOString();
  const admins = adminList(config.forumAdmins);

  // ---- session lookup for every /api request
  app.use('/api', async (req, res, next) => {
    const tok = readCookie(req, COOKIE);
    if (tok) {
      const s = await q('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?').get(sha(tok));
      if (s && s.expires_at > nowSql()) { req.uid = s.user_id; req.tokenHash = sha(tok); }
    }
    if (!req.uid && singleUser) req.uid = 1;
    const open = req.path === '/health' || req.path.startsWith('/auth/') || req.path.startsWith('/public/');
    if (!open && !req.uid) return res.status(401).json({ error: 'not_logged_in' });
    next();
  });

  const shape = (u) => ({
    id: u.id, name: u.name, username: u.username, email: u.email, mobile: u.mobile,
    emailVerified: !!u.email_verified, mobileVerified: !!u.mobile_verified, hasPassword: !!u.password_hash, google: !!u.google_id,
    avatarUrl: u.avatar_url ?? '', role: roleOf(u, admins),
  });
  async function login(req, res, uid, persistent) {
    const token = crypto.randomBytes(32).toString('base64url');
    await q('DELETE FROM sessions WHERE expires_at <= ?').run(nowSql());
    await q('INSERT INTO sessions (token_hash, user_id, expires_at, persistent) VALUES (?,?,?,?)')
      .run(sha(token), uid, new Date(Date.now() + (persistent ? 30 * DAY : DAY)).toISOString(), persistent ? 1 : 0);
    setSessionCookie(req, res, token, persistent);
  }
  const byIdentifier = async (id) => await q(`SELECT * FROM users WHERE ${id.type === 'email' ? 'email' : 'mobile'} = ?`).get(id.value);
  async function uniqueUsername(seed) {
    const base = (String(seed).toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) || 'learner').padEnd(3, '0');
    let name = base;
    while (RESERVED.has(name) || await q('SELECT 1 FROM users WHERE lower(username) = ?').get(name)) name = `${base.slice(0, 14)}${crypto.randomInt(100, 9999)}`;
    return name;
  }
  /** the very first account adopts the progress already stored under the original local user */
  async function createUser(fields) {
    const credentialed = (await q('SELECT COUNT(*) n FROM users WHERE password_hash IS NOT NULL OR google_id IS NOT NULL').get()).n;
    const legacy = await q('SELECT id FROM users WHERE id = 1 AND password_hash IS NULL AND google_id IS NULL AND email IS NULL AND mobile IS NULL').get();
    const cols = { name: fields.name, username: fields.username, email: fields.email ?? null, mobile: fields.mobile ?? null, password_hash: fields.password_hash ?? null,
      google_id: fields.google_id ?? null, email_verified: fields.email_verified ? 1 : 0, avatar_url: fields.avatar_url ?? '' };
    if (!credentialed && legacy) {
      await q(`UPDATE users SET ${Object.keys(cols).map((k) => `${k} = ?`).join(', ')} WHERE id = 1`).run(...Object.values(cols));
      return 1;
    }
    return Number((await q(`INSERT INTO users (${Object.keys(cols).join(', ')}) VALUES (${Object.keys(cols).map(() => '?').join(', ')})`).run(...Object.values(cols))).lastInsertRowid);
  }

  // ---- one-time codes
  async function issueCode(uid, purpose, destination) {
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await q('DELETE FROM verification_codes WHERE user_id = ? AND purpose = ?').run(uid, purpose);
    await q('INSERT INTO verification_codes (user_id, purpose, destination, code_hash, expires_at) VALUES (?,?,?,?,?)')
      .run(uid, purpose, destination, sha(`${code}:${uid}:${purpose}`), new Date(Date.now() + 15 * 60000).toISOString());
    return code;
  }
  async function checkCode(uid, purpose, code) {
    const r = await q('SELECT * FROM verification_codes WHERE user_id = ? AND purpose = ? ORDER BY id DESC LIMIT 1').get(uid, purpose);
    if (!r || r.expires_at <= nowSql()) return 'expired';
    if (r.attempts >= 5) return 'too_many';
    const good = sha(`${String(code).trim()}:${uid}:${purpose}`);
    if (good.length !== r.code_hash.length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(r.code_hash))) {
      await q('UPDATE verification_codes SET attempts = attempts + 1 WHERE id = ?').run(r.id);
      return 'wrong';
    }
    await q('DELETE FROM verification_codes WHERE user_id = ? AND purpose = ?').run(uid, purpose);
    return 'ok';
  }
  const codeCooldown = async (uid, purpose) => {
    const r = await q('SELECT created_at FROM verification_codes WHERE user_id = ? AND purpose = ? ORDER BY id DESC LIMIT 1').get(uid, purpose);
    return r ? Date.now() - Date.parse(r.created_at.replace(' ', 'T') + 'Z') < 30000 : false;
  };
  async function sendCode(user, purpose) {
    if (!user.email) return { sent: false, reason: 'no_email' };
    const code = await issueCode(user.id, purpose, user.email);
    const text = purpose === 'reset'
      ? `Your QuestionHour password reset code is ${code}. It expires in 15 minutes. If you did not ask for this, ignore this email.`
      : `Your QuestionHour verification code is ${code}. It expires in 15 minutes.`;
    const html = codeEmailHtml(purpose === 'reset' ? 'Reset your password' : 'Verify your email', code,
      purpose === 'reset' ? 'It expires in 15 minutes. If you did not ask for this, ignore this email.' : 'It expires in 15 minutes.');
    try {
      await mailer.send(user.email, purpose === 'reset' ? 'Reset your QuestionHour password' : 'Verify your QuestionHour email', text, html);
    } catch (e) {
      console.error(`[mail] could not send ${purpose} code to user ${user.id}:`, e?.message ?? e);
      return { sent: false, channel: 'email', reason: 'mail_failed', ...(exposeCodes ? { devCode: code } : {}) };
    }
    return { sent: true, channel: 'email', ...(exposeCodes ? { devCode: code } : {}) };
  }

  const bad = (res, status, error, message) => res.status(status).json({ error, message });
  const WRONG = 'Incorrect email, mobile number or password. Check them and try again.';
  const NO_ID = 'Enter a valid email or 10-digit mobile number.';

  app.get('/api/auth/config', (_req, res) => res.json({ googleClientId: config.googleClientId || null, emailConfigured: mailer.configured, smsConfigured: false }));

  app.get('/api/auth/me', async (req, res) => {
    if (!req.uid) return bad(res, 401, 'not_logged_in', 'Not logged in.');
    res.json({ user: shape(await q('SELECT * FROM users WHERE id = ?').get(req.uid)) });
  });

  app.post('/api/auth/signup', async (req, res, next) => {
    try {
      const b = req.body ?? {};
      const name = String(b.name ?? '').trim().slice(0, 60);
      const id = parseIdentifier(b.identifier);
      if (!name) return bad(res, 400, 'invalid', 'Enter your name.');
      if (!id) return bad(res, 400, 'invalid_identifier', NO_ID);
      const pwErr = passwordProblem(b.password);
      if (pwErr) return bad(res, 400, 'weak_password', pwErr);
      if (b.acceptTerms !== true) return bad(res, 400, 'terms', 'Accept the Terms and Privacy Policy to continue.');
      if (await byIdentifier(id)) return bad(res, 409, 'account_exists', 'An account with this ' + (id.type === 'email' ? 'email' : 'mobile number') + ' already exists. Log in instead.');
      const hash = await hashPassword(b.password);
      const uid = await createUser({ name, username: await uniqueUsername(id.type === 'email' ? id.value.split('@')[0] : name), password_hash: hash, [id.type]: id.value });
      await login(req, res, uid, true);
      const user = await q('SELECT * FROM users WHERE id = ?').get(uid);
      let verify = id.type === 'email' ? await sendCode(user, 'verify') : { sent: false, channel: 'mobile', reason: 'sms_not_configured' };
      if (verify.reason === 'mail_failed') verify = { ...verify, sent: true };   // account exists now: land on the verify page, where "resend" can retry
      res.status(201).json({ user: shape(user), isNew: true, verify });
    } catch (e) { next(e); }
  });

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const { identifier, password, remember } = req.body ?? {};
      const id = parseIdentifier(identifier);
      if (!id) return bad(res, 400, 'invalid_identifier', NO_ID);
      if (typeof password !== 'string' || !password) return bad(res, 400, 'invalid', 'Enter your password.');
      const key = `${id.type}:${id.value}`;
      const wait = throttle.check(key);
      if (wait) return bad(res, 429, 'too_many_attempts', `Too many attempts. Try again in ${wait} minute${wait === 1 ? '' : 's'}.`);
      const user = await byIdentifier(id);
      const ok = await checkPassword(password, user?.password_hash);
      if (!user || !ok) { throttle.fail(key); return bad(res, 401, 'invalid_credentials', WRONG); }
      throttle.clear(key);
      await login(req, res, user.id, remember === true);
      res.json({ user: shape(user) });
    } catch (e) { next(e); }
  });

  app.post('/api/auth/logout', async (req, res) => {
    if (req.tokenHash) await q('DELETE FROM sessions WHERE token_hash = ?').run(req.tokenHash);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/verify', async (req, res) => {
    if (!req.uid) return bad(res, 401, 'not_logged_in', 'Not logged in.');
    const r = await checkCode(req.uid, 'verify', req.body?.code);
    if (r === 'ok') { await q('UPDATE users SET email_verified = 1 WHERE id = ?').run(req.uid); return res.json({ ok: true }); }
    const msg = { expired: 'That code has expired. Request a new one.', too_many: 'Too many wrong codes. Request a new one.', wrong: 'That code is not right. Check it and try again.' }[r];
    bad(res, 400, r, msg);
  });

  app.post('/api/auth/resend', async (req, res, next) => {
    try {
      if (!req.uid) return bad(res, 401, 'not_logged_in', 'Not logged in.');
      const user = await q('SELECT * FROM users WHERE id = ?').get(req.uid);
      if (!user.email) return bad(res, 400, 'no_email', 'Add an email address to verify.');
      if (user.email_verified) return res.json({ sent: false, already: true });
      if (await codeCooldown(user.id, 'verify')) return bad(res, 429, 'cooldown', 'Wait a few seconds before asking for another code.');
      const sent = await sendCode(user, 'verify');
      if (sent.reason === 'mail_failed') return bad(res, 502, 'mail_failed', 'We could not send the email right now. Try again in a minute.');
      res.json(sent);
    } catch (e) { next(e); }
  });

  app.post('/api/auth/forgot', async (req, res, next) => {
    try {
      const id = parseIdentifier(req.body?.identifier);
      if (!id) return bad(res, 400, 'invalid_identifier', NO_ID);
      const key = `forgot:${id.type}:${id.value}`;
      if (throttle.check(key)) return bad(res, 429, 'too_many_attempts', 'Too many requests. Try again later.');
      throttle.fail(key);
      const user = await byIdentifier(id);
      // same answer whether or not the account exists, so this cannot be used to look accounts up
      const out = { ok: true, channel: id.type, message: id.type === 'email' ? 'If an account exists for that email, we have sent a 6-digit code.' : 'Password reset by mobile is not available yet. Use your email address, or sign in with Google.' };
      if (user && id.type === 'email' && !await codeCooldown(user.id, 'reset')) {
        const sent = await sendCode(user, 'reset');
        if (sent.devCode) out.devCode = sent.devCode;
      }
      res.json(out);
    } catch (e) { next(e); }
  });

  app.post('/api/auth/reset', async (req, res, next) => {
    try {
      const { identifier, code, password } = req.body ?? {};
      const id = parseIdentifier(identifier);
      const user = id && id.type === 'email' ? await byIdentifier(id) : null;
      const pwErr = passwordProblem(password);
      if (pwErr) return bad(res, 400, 'weak_password', pwErr);
      const r = user ? await checkCode(user.id, 'reset', code) : 'wrong';
      if (r !== 'ok') return bad(res, 400, r, { expired: 'That code has expired. Request a new one.', too_many: 'Too many wrong codes. Request a new one.', wrong: 'That code is not right. Check it and try again.' }[r]);
      await q('UPDATE users SET password_hash = ?, email_verified = 1 WHERE id = ?').run(await hashPassword(password), user.id);
      await q('DELETE FROM sessions WHERE user_id = ?').run(user.id);   // sign out everywhere
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  /**
   * Delete my account and everything stored with it. Asks for the password when the account has one;
   * a Google-only account confirms by typing DELETE. The Play Store requires this.
   */
  app.post('/api/auth/delete-account', async (req, res, next) => {
    try {
      if (!req.uid) return bad(res, 401, 'not_logged_in', 'Not logged in.');
      if (singleUser) return bad(res, 400, 'single_user', 'This server runs without accounts.');
      const user = await q('SELECT * FROM users WHERE id = ?').get(req.uid);
      if (!user) return bad(res, 404, 'not_found', 'Account not found.');
      const { password, confirm } = req.body ?? {};
      if (confirm !== 'DELETE') return bad(res, 400, 'confirm', 'Type DELETE to confirm.');
      if (user.password_hash) {
        const key = `delete:${user.id}`;
        const wait = throttle.check(key);
        if (wait) return bad(res, 429, 'too_many_attempts', `Too many attempts. Try again in ${wait} minute${wait === 1 ? '' : 's'}.`);
        if (typeof password !== 'string' || !(await checkPassword(password, user.password_hash))) { throttle.fail(key); return bad(res, 401, 'wrong_password', 'That password is not right.'); }
        throttle.clear(key);
      }
      await deleteUser(db, user.id);
      clearSessionCookie(req, res);
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  app.post('/api/auth/google', async (req, res, next) => {
    try {
      if (!config.googleClientId) return bad(res, 503, 'google_not_configured', 'Google sign-in is not set up on this server.');
      let g;
      try { g = await verifyGoogleIdToken(req.body?.credential, { clientId: config.googleClientId, getKeys: fetchKeys }); }
      catch { return bad(res, 401, 'invalid_google_token', 'Could not verify your Google sign-in. Try again.'); }
      let user = await q('SELECT * FROM users WHERE google_id = ?').get(g.sub);
      let isNew = false;
      if (!user) {
        const same = await q('SELECT * FROM users WHERE email = ?').get(g.email);
        if (same) {
          // Google has proven the address. If we had not verified it, whoever registered it first may be someone else:
          // drop their password and sessions so only the Google owner can get in.
          await q('UPDATE users SET google_id = ?, email_verified = 1, password_hash = CASE WHEN email_verified = 1 THEN password_hash ELSE NULL END WHERE id = ?').run(g.sub, same.id);
          if (!same.email_verified) await q('DELETE FROM sessions WHERE user_id = ?').run(same.id);
          user = await q('SELECT * FROM users WHERE id = ?').get(same.id);
        } else {
          const uid = await createUser({ name: g.name || g.email.split('@')[0], username: await uniqueUsername(g.email.split('@')[0]), email: g.email, google_id: g.sub, email_verified: true, avatar_url: /^https:\/\//.test(g.picture) ? g.picture : '' });
          user = await q('SELECT * FROM users WHERE id = ?').get(uid);
          isNew = true;
        }
      }
      await login(req, res, user.id, req.body?.remember !== false);
      res.json({ user: shape(user), isNew });
    } catch (e) { next(e); }
  });
}

/** every row that belongs to a user, then the user. Tables created with ON DELETE CASCADE follow on their own. */
export async function deleteUser(db, uid) {
  await db.tx(async () => {
    for (const t of ['attempts', 'notes', 'bookmarks', 'skips', 'quiz_sessions']) await db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).run(uid);
    await db.prepare('DELETE FROM users WHERE id = ?').run(uid);
  });
}
