import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { newDb } from './helpers.js';
import { migrate } from '../src/migrate.js';
import { createApp } from '../src/app.js';
import { allocate } from '../src/paper.js';

let server, base, db, locked, lockedBase;
before(async () => {
  db = await newDb(); await migrate(db);
  await db.exec(`INSERT INTO subjects (id, slug, name, position) VALUES (1,'polity','Polity',0),(2,'history','History',1)`);
  await db.exec(`INSERT INTO topics (id, subject_id, name, origin) VALUES (1,1,'Preamble','t'),(2,1,'Parliament','t'),(3,2,'Mauryas','t')`);
  const ins = db.prepare(`INSERT INTO questions (id, subject_id, topic_id, stem, kind, payload, options, answer, accepted, explanation, quality, source_hash, origin)
                          VALUES (?,?,?,?, 'plain','{}','["a","b","c","d"]',?,'[]','SECRET-EXPLANATION',?,?,'t')`);
  for (let i = 1; i <= 8; i++) await ins.run(i, 1, i <= 4 ? 1 : 2, 'Polity Q' + i, 0, 'ok', 'h' + i);   // topic 1: Q1-4, topic 2: Q5-8
  for (let i = 9; i <= 12; i++) await ins.run(i, 2, 3, 'History Q' + i, 0, 'ok', 'h' + i);
  await ins.run(13, 1, 1, 'Polity corrupt', 0, 'corrupt', 'h13');       // never goes on a paper
  await ins.run(14, 1, 2, 'Polity no answer', null, 'ok', 'h14');       // never goes on a paper
  server = createApp(db, { singleUser: true }).listen(0); base = `http://localhost:${server.address().port}`;
  locked = createApp(db, {}).listen(0); lockedBase = `http://localhost:${locked.address().port}`;
});
after(() => { server.close(); locked.close(); });
const call = async (path, method = 'GET', body, root = base) => {
  const r = await fetch(root + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
};

test('allocate: equal shares, short groups hand their share on', () => {
  assert.deepEqual(allocate(6, [10, 10, 10]), [2, 2, 2]);
  assert.deepEqual(allocate(7, [10, 10, 10]), [3, 2, 2]);
  assert.deepEqual(allocate(10, [1, 10, 10]), [1, 5, 4]);
  assert.deepEqual(allocate(50, [2, 3]), [2, 3]);
  assert.deepEqual(allocate(5, []), []);
});

test('paper has questions and options only, never answers', async () => {
  const r = await call('/api/papers', 'POST', { subjects: ['polity'], size: 5 });
  assert.equal(r.status, 200); assert.equal(r.body.total, 5);
  const raw = JSON.stringify(r.body);
  assert.ok(!raw.includes('SECRET-EXPLANATION'));
  for (const k of ['answer', 'accepted', 'explanation', 'notes', 'sources', 'quality']) assert.ok(!raw.includes(`"${k}"`), k);
  for (const x of r.body.questions) {
    assert.deepEqual(Object.keys(x).sort(), ['id', 'kind', 'options', 'payload', 'stem', 'subject', 'subjectName', 'topic'].sort());
    assert.equal(x.options.length, 4);
  }
  assert.equal(r.body.title, 'Practice Paper · Polity');
});

test('corrupt and unanswered questions are never used', async () => {
  const r = await call('/api/papers', 'POST', { subjects: ['polity'], size: 200 });
  assert.equal(r.body.total, 8);
  assert.ok(r.body.questions.every((x) => ![13, 14].includes(x.id)));
});

test('questions are shared evenly between the chosen topics', async () => {
  const r = (await call('/api/papers', 'POST', { subjects: ['polity'], topics: [1, 2], size: 4 })).body;
  const by = (t) => r.questions.filter((x) => x.topic === t).length;
  assert.equal(by('Preamble'), 2); assert.equal(by('Parliament'), 2);
  const odd = (await call('/api/papers', 'POST', { subjects: ['polity'], topics: [1, 2], size: 5 })).body;
  assert.equal(Math.abs(odd.questions.filter((x) => x.topic === 'Preamble').length - odd.questions.filter((x) => x.topic === 'Parliament').length), 1);
  const multi = (await call('/api/papers', 'POST', { subjects: ['polity', 'history'], size: 4 })).body;
  assert.equal(multi.questions.filter((x) => x.subject === 'polity').length, 2);
  assert.equal(multi.questions.filter((x) => x.subject === 'history').length, 2);
});

test('topics narrow only their own subject; the other subjects stay whole', async () => {
  const r = (await call('/api/papers', 'POST', { subjects: ['polity', 'history'], topics: [1], size: 4 })).body;
  assert.equal(r.total, 4);
  assert.equal(r.questions.filter((x) => x.topic === 'Preamble').length, 2);
  assert.equal(r.questions.filter((x) => x.subject === 'history').length, 2);
  assert.ok(r.questions.every((x) => x.topic !== 'Parliament'));
  const all = (await call('/api/papers', 'POST', { subjects: ['polity', 'history'], topics: [1], size: 200 })).body;
  assert.equal(all.total, 4 + 4);                                   // Preamble (4) + all of History (4)
  assert.equal((await call('/api/papers/preview?subjects=polity,history&topics=1')).body.available, 8);
  assert.equal((await call('/api/papers', 'POST', { subjects: ['history'], topics: [1] })).status, 400);   // topic of another subject
});

test('asking for more than exist returns what exists and says so', async () => {
  const r = (await call('/api/papers', 'POST', { subjects: ['history'], size: 50 })).body;
  assert.equal(r.requested, 50); assert.equal(r.total, 4);
  assert.equal(new Set(r.questions.map((x) => x.id)).size, 4);
});

test('size is capped at 200 and floored at 1', async () => {
  assert.equal((await call('/api/papers', 'POST', { size: 100000 })).body.requested, 200);
  assert.equal((await call('/api/papers', 'POST', { size: -5 })).body.requested >= 1, true);
});

test('bad input and empty results are 400', async () => {
  assert.equal((await call('/api/papers', 'POST', { kind: 'nope' })).status, 400);
  assert.equal((await call('/api/papers', 'POST', { pick: 'nope' })).status, 400);
  const none = await call('/api/papers', 'POST', { subjects: ['history'], topics: [1] });
  assert.equal(none.status, 400); assert.match(none.body.error, /no questions/);
  assert.equal((await call('/api/papers/preview?kind=nope')).status, 400);
});

test('mistakes mode uses the notebook; a paper never writes attempts or touches an active quiz', async () => {
  const c = (await call('/api/quizzes', 'POST', { subjects: ['history'], size: 2 })).body;
  const quiz = (await call(`/api/quizzes/${c.id}`)).body;
  const wrong = quiz.questions[0].id;
  await call(`/api/quizzes/${c.id}/answer`, 'PUT', { questionId: wrong, selected: 3 });   // the right answer is 0
  const count = async (t) => (await db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get()).n;
  const attempts = await count('attempts'), sessions = await count('quiz_sessions');

  const m = (await call('/api/papers', 'POST', { pick: 'mistakes', size: 20 })).body;
  assert.deepEqual(m.questions.map((x) => x.id), [wrong]);
  const u = (await call('/api/papers', 'POST', { subjects: ['history'], pick: 'unattempted', size: 1 })).body;
  assert.equal(u.total, 1); assert.notEqual(u.questions[0].id, wrong);

  assert.equal(await count('attempts'), attempts); assert.equal(await count('quiz_sessions'), sessions);
  const active = (await call('/api/quizzes/active')).body;
  assert.equal(active.id, c.id); assert.equal(active.answered, 1);
});

test('login is required', async () => {
  assert.equal((await call('/api/papers', 'POST', { size: 5 }, lockedBase)).status, 401);
  assert.equal((await call('/api/papers/preview', 'GET', undefined, lockedBase)).status, 401);
});
