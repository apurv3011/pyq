import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { newDb } from './helpers.js';
import { migrate } from '../src/migrate.js';
import { createApp } from '../src/app.js';
import { bucket } from '../src/quiz.js';

let server, base, db;
before(async () => {
  db = await newDb(); await migrate(db);
  await db.exec(`INSERT INTO subjects (id, slug, name, position) VALUES (1,'polity','Polity',0),(2,'history','History',1)`);
  await db.exec(`INSERT INTO topics (id, subject_id, name, origin) VALUES (1,1,'Preamble','t'),(2,1,'Parliament','t'),(3,2,'Mauryas','t')`);
  const ins = db.prepare(`INSERT INTO questions (id, subject_id, topic_id, stem, kind, payload, options, answer, accepted, explanation, source_hash, origin)
                          VALUES (?,?,?,?, 'plain','{}','["a","b","c","d"]',0,'[]','because',?,'t')`);
  for (let i = 1; i <= 8; i++) await ins.run(i, 1, i <= 4 ? 1 : 2, 'Polity Q' + i, 'h' + i);
  for (let i = 9; i <= 12; i++) await ins.run(i, 2, 3, 'History Q' + i, 'h' + i);
  server = createApp(db, { singleUser: true }).listen(0); base = `http://localhost:${server.address().port}`;
});
after(() => server.close());
const call = async (path, method = 'GET', body) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
};

test('home on a fresh account; Smart Quiz is locked', async () => {
  const h = (await call('/api/home')).body;
  assert.equal(h.active, null); assert.equal(h.take.available, 12); assert.equal(h.smart.queued, 0);
  assert.equal(h.heatmap.preview.length, 8);
  const s = await call('/api/quizzes/smart', 'POST', {});
  assert.equal(s.status, 400); assert.match(s.body.error, /unlocks/);
});
test('preview counts the pool', async () => {
  const p = (await call('/api/quizzes/preview?subjects=history')).body;
  assert.deepEqual(p, { available: 4, unattempted: 4, toFix: 0 });
  assert.equal((await call('/api/quizzes/preview?kind=nope')).status, 400);
});
test('quiz: create, hidden answers, answer, duplicate answer, one active at a time', async () => {
  const c = await call('/api/quizzes', 'POST', { subjects: ['polity'], size: 3 });
  assert.equal(c.status, 201); assert.equal(c.body.total, 3);
  const q = (await call(`/api/quizzes/${c.body.id}`)).body;
  assert.equal(q.title, 'Quiz · Polity'); assert.equal(q.answered, 0);
  assert.ok(q.questions.every((x) => x.answer === null && x.hidden && x.explanation === null));
  const [a, b] = q.questions;
  let r = (await call(`/api/quizzes/${c.body.id}/answer`, 'PUT', { questionId: a.id, selected: 0 })).body;
  assert.equal(r.isCorrect, true); assert.equal(r.explanation, 'because');
  r = (await call(`/api/quizzes/${c.body.id}/answer`, 'PUT', { questionId: b.id, selected: 2 })).body;
  assert.equal(r.isCorrect, false);
  assert.equal((await call(`/api/quizzes/${c.body.id}/answer`, 'PUT', { questionId: a.id, selected: 1 })).status, 409);
  assert.equal((await call(`/api/quizzes/${c.body.id}/answer`, 'PUT', { questionId: 999, selected: 1 })).status, 400);
  assert.equal((await call('/api/home')).body.active.answered, 2);
  const again = await call('/api/quizzes', 'POST', { subjects: ['history'] });
  assert.equal(again.status, 409); assert.equal(again.body.error, 'quiz_in_progress');
  // finishing records the unanswered question as skipped
  const f = (await call(`/api/quizzes/${c.body.id}/finish`, 'POST')).body;
  assert.deepEqual({ ...f, mode: undefined, negative: undefined }, { total: 3, correct: 1, wrong: 1, skipped: 1, accuracy: 33, mode: undefined, negative: undefined });
  assert.equal(f.mode, 'practice');
  const done = (await call(`/api/quizzes/${c.body.id}`)).body;
  assert.equal(done.status, 'finished'); assert.ok(done.questions.every((x) => x.answer === 0));
});
test('notebook holds wrong and skipped, filters by reason, and drops a question once answered correctly', async () => {
  let n = (await call('/api/notebook')).body;
  assert.equal(n.total, 2);
  assert.deepEqual(n.items.map((i) => i.reason).sort(), ['skipped', 'wrong']);
  const wrong = n.items.find((i) => i.reason === 'wrong');
  assert.equal(wrong.yourAnswer, 2); assert.equal(wrong.question.answer, 0);
  assert.equal((await call('/api/notebook?reason=skipped')).body.total, 1);
  assert.equal((await call('/api/notebook?subject=history')).body.total, 0);
  assert.equal((await call('/api/profile/summary')).body.counts.toRevise, 2);
  await call('/api/attempts', 'POST', { questionId: wrong.question.id, selected: 0 });
  n = (await call('/api/notebook')).body;
  assert.equal(n.total, 1); assert.equal(n.items[0].reason, 'skipped');
});
test('new quizzes favour unattempted and to-fix questions over ones already answered correctly', async () => {
  for (const id of [9, 10, 11, 12]) await call('/api/attempts', 'POST', { questionId: id, selected: 0 }); // history all correct
  const c = await call('/api/quizzes', 'POST', { size: 6 });
  const ids = (await call(`/api/quizzes/${c.body.id}`)).body.questions.map((x) => x.id);
  assert.ok(ids.every((id) => id < 9), `history questions were already correct, got ${ids}`);
  await call(`/api/quizzes/${c.body.id}`, 'DELETE');
  assert.equal((await call('/api/quizzes/active')).body, null);
});
test('Smart Quiz takes the notebook, most-missed first', async () => {
  const ids = (await call('/api/notebook')).body.items.map((i) => i.question.id);
  const target = ids[0];
  await call('/api/attempts', 'POST', { questionId: target, selected: 3 });
  await call('/api/attempts', 'POST', { questionId: target, selected: 2 });
  const s = await call('/api/quizzes/smart', 'POST', { size: 5 });
  assert.equal(s.status, 201);
  const qz = (await call(`/api/quizzes/${s.body.id}`)).body;
  assert.equal(qz.kind, 'smart'); assert.equal(qz.questions[0].id, target);
  // the same queue as a timed exam (Take Quiz → Smart, Exam mode)
  const e = await call('/api/quizzes/smart', 'POST', { size: 5, mode: 'exam', negative: true, replace: true });
  assert.equal(e.status, 201);
  const ex = (await call(`/api/quizzes/${e.body.id}`)).body;
  assert.equal(ex.mode, 'exam'); assert.equal(ex.negative, true); assert.match(ex.title, /^Smart Exam/);
});
test('heatmap buckets topics by accuracy, small samples are "learning", unseen are counted', async () => {
  const h = (await call('/api/heatmap')).body;
  const hist = h.subjects.find((s) => s.slug === 'history').topics[0];
  assert.equal(hist.bucket, 'strong'); assert.equal(hist.accuracy, 100);
  assert.equal(bucket(0.74), 'average'); assert.equal(bucket(0.49), 'weak');
  const polity = h.subjects.find((s) => s.slug === 'polity');
  assert.ok(polity.topics.every((t) => ['learning', 'weak', 'average', 'strong'].includes(t.bucket)));
});

test('exam mode: answers hidden, selections changeable, graded only on submit, marks with negative marking', async () => {
  await db.exec('DELETE FROM quiz_sessions; DELETE FROM attempts; DELETE FROM skips;');
  const c = await call('/api/quizzes', 'POST', { subjects: ['polity'], size: 4, mode: 'exam', negative: true });
  assert.equal(c.status, 201);
  let z = (await call(`/api/quizzes/${c.body.id}`)).body;
  assert.equal(z.mode, 'exam'); assert.equal(z.title, 'Exam · Polity'); assert.equal(z.negative, true);
  assert.ok(Date.parse(z.endsAt) - Date.parse(z.serverNow) > 4 * 70 * 1000 - 5000, 'about 72 s per question');
  assert.ok(z.questions.every((x) => x.answer === null && x.hidden));
  const ids = z.questions.map((x) => x.id);
  // pick: q0 right (0), q1 wrong (2), q2 right then changed to wrong, q3 left blank
  let r = (await call(`/api/quizzes/${c.body.id}/answer`, 'PUT', { questionId: ids[0], selected: 0 })).body;
  assert.equal(r.pending, true); assert.equal(r.isCorrect, undefined);
  await call(`/api/quizzes/${c.body.id}/answer`, 'PUT', { questionId: ids[1], selected: 2 });
  await call(`/api/quizzes/${c.body.id}/answer`, 'PUT', { questionId: ids[2], selected: 0 });
  await call(`/api/quizzes/${c.body.id}/answer`, 'PUT', { questionId: ids[2], selected: 3 });
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM attempts').get()).n, 0, 'nothing is graded before Submit');
  z = (await call(`/api/quizzes/${c.body.id}`)).body;
  assert.ok(z.questions.every((x) => x.answer === null), 'still hidden after answering');
  assert.equal(z.answered, 3);
  const f = (await call(`/api/quizzes/${c.body.id}/finish`, 'POST')).body;
  assert.deepEqual([f.correct, f.wrong, f.skipped], [1, 2, 1]);
  assert.equal(f.marks, 0.68); assert.equal(f.maxMarks, 8); assert.equal(f.timeLimitSec, 288);   // 1*2 - 2*0.66
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM attempts').get()).n, 3);
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM skips').get()).n, 1);
  z = (await call(`/api/quizzes/${c.body.id}`)).body;
  assert.equal(z.status, 'finished'); assert.ok(z.questions.every((x) => x.answer === 0));
});
test('exam without negative marking, and an exam that runs out of time is submitted automatically', async () => {
  const c = await call('/api/quizzes', 'POST', { subjects: ['history'], size: 3, mode: 'exam', replace: true });
  const ids = (await call(`/api/quizzes/${c.body.id}`)).body.questions.map((x) => x.id);
  await call(`/api/quizzes/${c.body.id}/answer`, 'PUT', { questionId: ids[0], selected: 1 });
  await db.prepare("UPDATE quiz_sessions SET ends_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), c.body.id);
  const late = await call(`/api/quizzes/${c.body.id}/answer`, 'PUT', { questionId: ids[1], selected: 0 });
  assert.equal(late.status, 409); assert.equal(late.body.error, 'time is up');
  const z = (await call(`/api/quizzes/${c.body.id}`)).body;
  assert.equal(z.status, 'finished'); assert.equal(z.result.marks, 0); assert.equal(z.result.wrong, 1); assert.equal(z.result.skipped, 2);
  assert.equal((await call('/api/quizzes/active')).body, null);
});
test('dashboard data: greeting, 7-day output, stats, focus topics, recent quizzes, subject filter', async () => {
  await db.exec('DELETE FROM quiz_sessions; DELETE FROM attempts; DELETE FROM skips;');
  const att = db.prepare('INSERT INTO attempts (user_id, question_id, selected, is_correct, created_at) VALUES (1,?,?,?,?)');
  const at = (n) => new Date(Date.now() - n * 864e5).toISOString().replace('T', ' ').slice(0, 19);
  for (const id of [1, 2, 3, 4]) await att.run(id, 0, 1, at(0));       // Preamble topic: 4 right today
  for (const id of [5, 6, 7]) await att.run(id, 1, 0, at(2));          // Parliament topic: 3 wrong two days ago
  await att.run(9, 0, 1, at(1));
  const c = await call('/api/quizzes', 'POST', { subjects: ['history'], size: 2 });
  for (const x of (await call(`/api/quizzes/${c.body.id}`)).body.questions) await call(`/api/quizzes/${c.body.id}/answer`, 'PUT', { questionId: x.id, selected: 0 });
  await call(`/api/quizzes/${c.body.id}/finish`, 'POST');
  const h = (await call('/api/home?tz=0')).body;
  assert.equal(h.name, 'me'); assert.equal(h.daily.length, 7); assert.equal(h.daily[6].today, true);
  assert.ok(h.daily[6].count >= 4); assert.equal(h.daily[4].count, 3);
  assert.equal(h.focus[0].name, 'Parliament'); assert.equal(h.focus[0].accuracy, 0); assert.equal(h.heatmap.weak, 1);
  assert.equal(h.stats.total, 12); assert.ok(h.stats.solved >= 5); assert.ok(h.streak >= 1);
  assert.equal(h.recent[0].title, 'Quiz · History'); assert.equal(h.recent[0].total, 2);
  const p = (await call('/api/home?tz=0&subject=polity')).body;
  assert.equal(p.subject.name, 'Polity'); assert.equal(p.stats.total, 8); assert.equal(p.take.available, 8);
  assert.ok(p.focus.every((f) => f.subject === 'polity'));
});
