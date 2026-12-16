import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { newDb } from './helpers.js';
import { migrate } from '../src/migrate.js';
import { createApp } from '../src/app.js';

let server, base, db;
const mailer = { configured: false, send: async () => ({ delivered: false }) };

before(async () => {
  db = await newDb(); await migrate(db);
  await db.exec(`INSERT INTO subjects (id, slug, name, position) VALUES (1,'polity','Polity',0), (2,'history','History',1)`);
  await db.exec(`INSERT INTO topics (id, subject_id, name, origin) VALUES (1,1,'Preamble','t'), (2,2,'Mughals','t')`);
  for (let i = 1; i <= 12; i++) {
    await db.prepare(`INSERT INTO questions (id, subject_id, topic_id, stem, kind, payload, options, answer, accepted, source_hash, origin)
      VALUES (?,?,?,?,'plain','{}','["a","b","c","d"]',0,'[]',?,'t')`).run(i, i <= 6 ? 1 : 2, i <= 6 ? 1 : 2, `Question ${i}?`, `h${i}`);
  }
  server = createApp(db, { config: { exposeDevCodes: false }, mailer }).listen(0);
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

const jar = () => { let c = ''; return { set(r) { for (const x of r.headers.getSetCookie()) c = x.split(';')[0]; }, get: () => c }; };
async function call(path, cookies, { method = 'GET', body } = {}) {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(cookies?.get() ? { cookie: cookies.get() } : {}) }, body: body ? JSON.stringify(body) : undefined });
  cookies?.set(r);
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
async function user(name, email, username) {
  const c = jar();
  const r = await call('/api/auth/signup', c, { method: 'POST', body: { name, identifier: email, password: 'Prelims2027', acceptTerms: true } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await call('/api/profile', c, { method: 'PUT', body: { name, username } })).status, 200);
  return c;
}
const answer = (c, questionId, selected) => call('/api/attempts', c, { method: 'POST', body: { questionId, selected } });

let asha, ravi, meena;
test('setup', async () => {
  asha = await user('Asha', 'asha@example.com', 'asha');
  ravi = await user('Ravi', 'ravi@example.com', 'ravi');
  meena = await user('Meena', 'meena@example.com', 'meena');
});

test('follow by username, one way, and unfollow', async () => {
  assert.equal((await call('/api/follows/ravi', asha, { method: 'PUT' })).body.following, true);
  assert.equal((await call('/api/follows/@Ravi', asha, { method: 'PUT' })).status, 200, 'following twice is fine');
  assert.equal((await call('/api/follows/asha', asha, { method: 'PUT' })).status, 400);
  assert.equal((await call('/api/follows/nobody', asha, { method: 'PUT' })).status, 404);
  await call('/api/follows/meena', asha, { method: 'PUT' });

  const a = (await call('/api/friends', asha)).body;
  assert.deepEqual(a.following.map((u) => u.username).sort(), ['meena', 'ravi']);
  assert.equal(a.followers.length, 0);
  const r = (await call('/api/friends', ravi)).body;
  assert.deepEqual(r.followers.map((u) => [u.username, u.following]), [['asha', false]]);

  await call('/api/follows/meena', asha, { method: 'DELETE' });
  assert.deepEqual((await call('/api/friends', asha)).body.following.map((u) => u.username), ['ravi']);
});

test('search finds people by username or name', async () => {
  const s = (await call('/api/friends/search?q=mee', asha)).body;
  assert.deepEqual(s.map((u) => [u.username, u.following]), [['meena', false]]);
  assert.deepEqual((await call('/api/friends/search?q=asha', asha)).body, [], 'not yourself');
  assert.deepEqual((await call('/api/friends/search?q=r', asha)).body, [], 'needs two letters');
});

test('leaderboard ranks you and the people you follow', async () => {
  for (const id of [1, 2, 3]) await answer(ravi, id, 0);      // 3 right
  for (const id of [1, 2]) await answer(asha, id, id === 1 ? 0 : 1); // 1 right, 1 wrong
  await answer(meena, 1, 0);                                   // not followed: not on Asha's board

  const b = (await call('/api/friends/leaderboard?period=week', asha)).body;
  assert.equal(b.period, 'week');
  assert.deepEqual(b.rows.map((r) => [r.username, r.correct, r.answered, r.me]), [['ravi', 3, 3, false], ['asha', 1, 2, true]]);
  assert.equal(b.rows[0].accuracy, 100);
  assert.equal(b.rows[0].streak, 1);
  assert.equal(b.rows[0].level, 'Aspirant');
  assert.equal((await call('/api/friends/leaderboard?period=all', asha)).body.rows[0].solved, 3);
});

test('compare shows both people per subject, and the follow links', async () => {
  await answer(ravi, 7, 1);
  const c = (await call('/api/users/ravi/compare', asha)).body;
  assert.equal(c.following, true);
  assert.equal(c.followsYou, false);
  assert.equal(c.followers, 1);
  assert.equal(c.them.solved, 3);
  assert.equal(c.me.solved, 1);
  assert.deepEqual(c.subjects.map((s) => [s.slug, s.them.solved, s.them.attempted, s.me.solved]), [['polity', 3, 3, 1], ['history', 0, 1, 0]]);
  const self = (await call('/api/users/asha/compare', asha)).body;
  assert.equal(self.self, true);
  assert.equal(self.me, null);
  assert.equal((await call('/api/users/nobody/compare', asha)).status, 404);
});

let cid;
test('challenge: same questions for everyone, scores hidden until you finish', async () => {
  const bad = await call('/api/challenges', asha, { method: 'POST', body: { to: ['nobody'] } });
  assert.equal(bad.status, 404);
  const r = await call('/api/challenges', asha, { method: 'POST', body: { to: ['ravi', 'meena'], subjects: ['polity'], size: 5 } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  cid = r.body.id;
  assert.equal(r.body.total, 5);
  assert.match(r.body.title, /5 questions · Polity/);
  assert.deepEqual(r.body.players.map((p) => [p.user.username, p.status]), [['asha', 'waiting'], ['ravi', 'waiting'], ['meena', 'waiting']]);

  assert.equal((await call('/api/challenges', ravi)).body.waiting, 1);
  const outsider = await user('Omkar', 'omkar@example.com', 'omkar');
  assert.equal((await call(`/api/challenges/${cid}`, outsider)).status, 404);

  // Ravi plays: all right
  const p = await call(`/api/challenges/${cid}/play`, ravi, { method: 'POST', body: {} });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  const quiz = (await call(`/api/quizzes/${p.body.id}`, ravi)).body;
  assert.equal(quiz.kind, 'challenge');
  assert.equal(quiz.challengeId, cid);
  assert.equal(quiz.mode, 'exam');
  for (const qq of quiz.questions) await call(`/api/quizzes/${p.body.id}/answer`, ravi, { method: 'PUT', body: { questionId: qq.id, selected: 0 } });
  await call(`/api/quizzes/${p.body.id}/finish`, ravi, { method: 'POST' });
  assert.equal((await call(`/api/challenges/${cid}/play`, ravi, { method: 'POST', body: {} })).body.id, p.body.id, 'playing again returns the same attempt');

  // Asha has not finished: sees that Ravi finished but not his score
  let v = (await call(`/api/challenges/${cid}`, asha)).body;
  const rv = v.players.find((x) => x.user.username === 'ravi');
  assert.equal(rv.status, 'finished');
  assert.equal(rv.correct, undefined);
  assert.equal(v.revealed, false);

  // Asha plays: answers 2 of 5 right
  const a = (await call(`/api/challenges/${cid}/play`, asha, { method: 'POST', body: {} })).body;
  const aq = (await call(`/api/quizzes/${a.id}`, asha)).body;
  assert.deepEqual(aq.questions.map((x) => x.id), quiz.questions.map((x) => x.id), 'same questions, same order');
  for (const [i, qq] of aq.questions.entries()) await call(`/api/quizzes/${a.id}/answer`, asha, { method: 'PUT', body: { questionId: qq.id, selected: i < 2 ? 0 : 1 } });
  await call(`/api/quizzes/${a.id}/finish`, asha, { method: 'POST' });

  v = (await call(`/api/challenges/${cid}`, asha)).body;
  assert.equal(v.revealed, true);
  assert.deepEqual(v.players.filter((x) => x.rank).sort((a, b) => a.rank - b.rank).map((x) => [x.user.username, x.rank, x.correct]), [['ravi', 1, 5], ['asha', 2, 2]]);

  // Meena declines
  await call(`/api/challenges/${cid}/decline`, meena, { method: 'POST' });
  const m = (await call('/api/challenges', meena)).body;
  assert.equal(m.waiting, 0);
  assert.equal(m.challenges[0].declined, true);
});

test('challenge from a finished quiz keeps your score', async () => {
  const qz = await call('/api/quizzes', meena, { method: 'POST', body: { subjects: ['history'], size: 3, replace: true } });
  assert.equal(qz.status, 201, JSON.stringify(qz.body));
  assert.equal((await call('/api/challenges', meena, { method: 'POST', body: { to: ['asha'], quizId: qz.body.id } })).status, 400, 'not finished yet');
  const full = (await call(`/api/quizzes/${qz.body.id}`, meena)).body;
  for (const qq of full.questions) await call(`/api/quizzes/${qz.body.id}/answer`, meena, { method: 'PUT', body: { questionId: qq.id, selected: 0 } });
  await call(`/api/quizzes/${qz.body.id}/finish`, meena, { method: 'POST' });
  const c = await call('/api/challenges', meena, { method: 'POST', body: { to: ['asha'], quizId: qz.body.id } });
  assert.equal(c.status, 201, JSON.stringify(c.body));
  assert.equal(c.body.total, 3);
  const me = c.body.players.find((p) => p.me);
  assert.equal(me.status, 'finished');
  assert.equal(me.correct, 3);
});
