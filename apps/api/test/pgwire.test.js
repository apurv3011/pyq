import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { openDb, tx } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { createApp } from '../src/app.js';

/** drives the real `pg` driver (the one Neon uses) over the PostgreSQL wire protocol, served here by an in-process Postgres */
let engine, server, db, app, base;
before(async () => {
  engine = await PGlite.create();
  const port = 55000 + Math.floor(Math.random() * 5000);
  server = new PGLiteSocketServer({ db: engine, port, host: '127.0.0.1' });
  await server.start();
  process.env.PG_POOL_MAX = '1';                       // the in-process server serves one connection at a time
  db = await openDb(`postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`);
  await migrate(db);
  app = createApp(db, { config: { exposeDevCodes: false }, mailer: { configured: false, send: async () => ({}) } }).listen(0);
  base = `http://localhost:${app.address().port}`;
});
after(async () => { app.close(); await db.close(); await server.stop(); await engine.close(); });

const call = async (path, { method = 'GET', body, cookie } = {}) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})), cookie: r.headers.getSetCookie()[0]?.split(';')[0] };
};

test('pg driver: types, insert ids, camelCase aliases and transactions', async () => {
  assert.equal(db.dialect, 'pg');
  const ins = await db.prepare("INSERT INTO subjects (slug, name, position) VALUES (?,?,?)").run('s1', 'Subject 1', 1);
  assert.ok(ins.lastInsertRowid > 0, 'RETURNING id gives lastInsertRowid');
  const row = await db.prepare('SELECT COUNT(*) AS n, COUNT(*) AS toFix, ROUND(100.0 * 1 / 3, 1) AS pct FROM subjects').get();
  assert.equal(row.n, 1); assert.equal(typeof row.n, 'number'); assert.equal(row.toFix, 1); assert.equal(row.pct, 33.3);
  await assert.rejects(tx(db, async () => { await db.prepare("INSERT INTO subjects (slug, name, position) VALUES ('s2','Two',2)").run(); throw new Error('boom'); }), /boom/);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM subjects WHERE slug = 's2'").get()).n, 0, 'rolled back');
  await tx(db, async () => { await db.prepare("INSERT INTO subjects (slug, name, position) VALUES ('s3','Three',3)").run(); await db.prepare("INSERT INTO subjects (slug, name, position) VALUES ('s4','Four',4)").run(); });
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM subjects').get()).n, 3, 'committed');
});

test('end to end on the pg driver: sign up, session cookie, protected route, home dashboard', async () => {
  const s = await call('/api/auth/signup', { method: 'POST', body: { name: 'Pg User', identifier: 'pg@example.com', password: 'Prelims2027', acceptTerms: true } });
  assert.equal(s.status, 201); assert.equal(s.body.user.id, 1, 'first account adopts the seeded user row');
  assert.equal((await call('/api/subjects')).status, 401);
  const home = await call('/api/home?tz=330', { cookie: s.cookie });
  assert.equal(home.status, 200); assert.equal(home.body.name, 'Pg User'); assert.equal(home.body.daily.length, 7);
  const second = await call('/api/auth/signup', { method: 'POST', body: { name: 'Two', identifier: '9876543210', password: 'Mains2027x', acceptTerms: true } });
  assert.equal(second.status, 201); assert.equal(second.body.user.id, 2, 'identity sequence continues after the seeded row');
  assert.equal((await call('/api/profile', { cookie: second.cookie })).body.name, 'Two');
});
