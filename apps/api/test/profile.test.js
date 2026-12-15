import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { newDb } from './helpers.js';
import { migrate } from '../src/migrate.js';
import { createApp } from '../src/app.js';
import { streaks } from '../src/profile.js';

let server, base, db;
const day = (n) => { const d = new Date(Date.now() - n * 864e5); return d.toISOString().slice(0, 10) + ' 10:00:00'; };
before(async () => {
  db = await newDb(); await migrate(db);
  await db.exec(`INSERT INTO subjects (id, slug, name, position) VALUES (1,'polity','Polity',0)`);
  await db.exec(`INSERT INTO topics (id, subject_id, name, origin) VALUES (1,1,'Preamble','t')`);
  const ins = db.prepare(`INSERT INTO questions (id, subject_id, topic_id, stem, kind, payload, options, answer, accepted, source_hash, origin) VALUES (?,1,1,?, 'plain','{}','["a","b","c","d"]',0,'[]',?,'t')`);
  for (let i = 1; i <= 8; i++) await ins.run(i, 'Question ' + i, 'h' + i);
  const att = db.prepare('INSERT INTO attempts (user_id, question_id, selected, is_correct, time_ms, created_at) VALUES (1,?,?,?,?,?)');
  for (const [q, s, c, d] of [[1, 0, 1, 0], [2, 0, 1, 0], [3, 0, 1, 1], [4, 0, 1, 1], [5, 1, 0, 2], [6, 1, 0, 2]]) await att.run(q, s, c, 60000, day(d));
  server = createApp(db, { singleUser: true }).listen(0); base = `http://localhost:${server.address().port}`;
});
after(() => server.close());
const get = async (p) => (await fetch(base + p)).json();
const put = (p, body) => fetch(base + p, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('streak maths: longest run, and a streak stays alive until the day ends', () => {
  const days = ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-10', '2026-01-11'].map((d) => ({ d, c: 1 }));
  assert.deepEqual(streaks(days, 0, Date.parse('2026-01-11T12:00:00Z')), { max: 3, current: 2 });
  assert.deepEqual(streaks(days, 0, Date.parse('2026-01-12T12:00:00Z')), { max: 3, current: 2 });
  assert.deepEqual(streaks(days, 0, Date.parse('2026-01-14T12:00:00Z')), { max: 3, current: 0 });
});
test('profile defaults, update, and validation', async () => {
  assert.equal((await get('/api/profile')).username, 'me');
  const r = await put('/api/profile', { name: 'Apurv', username: 'apurv_3011', bio: 'Prelims 2027', organization: 'netmeds', github: 'https://github.com/apurv3011/', tags: ['polity', 'polity', 'csat'] });
  assert.equal(r.status, 200);
  const p = await r.json();
  assert.equal(p.github, 'apurv3011'); assert.deepEqual(p.tags, ['polity', 'csat']);
  assert.equal((await put('/api/profile', { name: 'A', username: 'abc', targetDate: '2027-05-24' })).status, 200);
  assert.equal((await get('/api/profile')).targetDate, '2027-05-24');
  assert.equal((await put('/api/profile', { name: 'A', username: 'abc', targetDate: 'soon' })).status, 400);
  assert.equal((await put('/api/profile', { name: '', username: 'x' })).status, 400);
  assert.equal((await put('/api/profile', { name: 'A', username: 'abc', avatarUrl: 'javascript:alert(1)' })).status, 400);
  assert.equal((await put('/api/profile', { name: 'A', username: 'abc', avatarUrl: 'avatar:b2s1h3c0e1m2a0t4' })).status, 200);
  assert.equal((await get('/api/profile')).avatarUrl, 'avatar:b2s1h3c0e1m2a0t4');
  assert.equal((await put('/api/profile', { name: 'A', username: 'abc', avatarUrl: 'avatar:<svg onload=x>' })).status, 400);
});
test('summary: solved, attempting, skills, badges, level', async () => {
  const s = await get('/api/profile/summary');
  assert.equal(s.solved, 4); assert.equal(s.attempting, 2); assert.equal(s.totalQuestions, 8);
  assert.equal(s.accuracy, 67); assert.equal(s.timeMinutes, 6);
  assert.equal(s.level.name, 'Aspirant'); assert.equal(s.level.next.at, 100);
  assert.equal(s.skills.developing.length + s.skills.weak.length + s.skills.strong.length, 1);
  assert.ok(s.badges.find((b) => b.id === 'first-step').earned);
  assert.ok(!s.badges.find((b) => b.id === 'century').earned);
  assert.equal(s.streak.max, 3);
});
test('activity: daily counts, active days, streaks', async () => {
  const a = await get('/api/profile/activity?tz=0');
  assert.equal(a.total, 6); assert.equal(a.activeDays, 3); assert.equal(a.maxStreak, 3); assert.equal(a.currentStreak, 3);
});
test('recent tabs', async () => {
  await put('/api/notes/1', { body: 'check Art 368' });
  assert.equal((await get('/api/profile/recent?tab=attempts')).length, 6);
  assert.equal((await get('/api/profile/recent?tab=wrong')).length, 2);
  assert.equal((await get('/api/profile/recent?tab=notes'))[0].note, 'check Art 368');
  assert.equal((await fetch(base + '/api/profile/recent?tab=nope')).status, 400);
  assert.equal((await get('/api/questions?id=3')).items[0].id, 3);
});

test('username check: format, reserved names, taken, and your own', async () => {
  await db.exec(`INSERT INTO users (id, name, username) VALUES (2, 'Riya', 'riya_k')`);
  await db.exec(`UPDATE users SET username = 'support' WHERE id = 1`);
  assert.equal((await put('/api/profile', { name: 'A', username: 'support' })).status, 200);   // an old reserved name can be kept
  assert.deepEqual(await get('/api/profile/username?u=ab'), { available: false, message: 'Use 3-30 letters, digits or underscores.' });
  assert.equal((await get('/api/profile/username?u=Admin')).available, false);
  assert.equal((await put('/api/profile', { name: 'A', username: 'admin' })).status, 400);
  assert.deepEqual(await get('/api/profile/username?u=RIYA_K'), { available: false, message: '@RIYA_K is taken.' });
  assert.equal((await put('/api/profile', { name: 'A', username: 'Riya_K' })).status, 409);
  assert.equal((await get('/api/profile/username?u=@new_name')).available, true);
  assert.equal((await put('/api/profile', { name: 'A', username: 'new_name' })).status, 200);
  assert.equal((await get('/api/profile/username?u=new_name')).available, true);           // already yours
});
