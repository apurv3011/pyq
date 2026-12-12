import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { newDb } from './helpers.js';
import { migrate } from '../src/migrate.js';
import { createApp } from '../src/app.js';
import { examOf } from '../src/exams.js';

let server, base, db;
before(async () => {
  db = await newDb(); await migrate(db);
  await db.exec(`INSERT INTO subjects (id, slug, name, position) VALUES (1,'polity','Polity',0),(2,'history','History',1)`);
  const ins = db.prepare(`INSERT INTO questions (id, subject_id, stem, kind, payload, options, answer, accepted, quality, source_hash, origin)
                          VALUES (?,?,?, 'plain','{}','["a","b","c","d"]',0,'[]','ok',?,'t')`);
  for (let i = 1; i <= 6; i++) await ins.run(i, i <= 4 ? 1 : 2, 'Q' + i, 'h' + i);
  const src = db.prepare('INSERT INTO question_sources (question_id, board, stage, year, label) VALUES (?,?,?,?,?)');
  await src.run(1, 'UPPCS', 'Pre', 2015, '');
  await src.run(1, 'U.P.P.C.S', 'Mains', 2010, '');   // same exam, other spelling: still one question
  await src.run(2, 'U.P. P.C.S', 'Mains', 2015, '');
  await src.run(3, 'BPSC (Pre)', '', 2019, '');        // stage only in the board name
  await src.run(4, 'Unknown', '', 0, '');
  await src.run(5, 'UPPCS', 'Pre', 2012, '');
  await src.run(6, 'IAS / UPSC (Civil Services)', 'Pre', 2020, '');
  server = createApp(db, { singleUser: true }).listen(0); base = `http://localhost:${server.address().port}`;
});
after(() => server.close());
const get = async (path) => { const r = await fetch(base + path); return { status: r.status, body: await r.json() }; };
const ids = async (qs) => (await get('/api/questions?' + qs)).body.items.map((x) => x.id).sort();

test('board spellings fold into one exam', () => {
  for (const b of ['UPPCS', 'U.P.P.C.S', 'U. P. P. C. S', 'UP.P.C.S', 'UPPCS (Special)']) assert.equal(examOf(b)?.slug, 'uppcs', b);
  assert.equal(examOf('U.P.P.C.S. Lower')?.slug, 'up-lower');
  assert.equal(examOf('BPSC (Pre) — Re-Exam')?.slug, 'bpsc');
  assert.equal(examOf('BPSC CDPO (Pre)')?.slug, 'bpsc-cdpo');
  assert.equal(examOf('Uttrakhand P.C.S')?.slug, 'uk-pcs');
  assert.equal(examOf('Unknown'), null);
});

test('exam list counts distinct questions per exam and stage', async () => {
  const all = (await get('/api/exams')).body;
  const up = all.find((e) => e.slug === 'uppcs');
  assert.deepEqual(up, { slug: 'uppcs', name: 'UPPCS', count: 3, pre: 2, mains: 2 });
  assert.deepEqual(all.find((e) => e.slug === 'bpsc'), { slug: 'bpsc', name: 'BPSC', count: 1, pre: 1, mains: 0 });
  assert.ok(!all.some((e) => e.name === 'Unknown'));
  assert.equal((await get('/api/exams?subject=history')).body.find((e) => e.slug === 'uppcs').count, 1);
});

test('practice filters by exam, stage and year of the same paper', async () => {
  assert.deepEqual(await ids('exam=uppcs'), [1, 2, 5]);
  assert.deepEqual(await ids('exam=uppcs&stage=mains'), [1, 2]);
  assert.deepEqual(await ids('exam=uppcs&subject=polity&stage=pre'), [1]);
  assert.deepEqual(await ids('exam=uppcs&year=2015&stage=mains'), [2]);   // Q1 was Pre in 2015, Mains in 2010
  assert.deepEqual(await ids('exam=bpsc&stage=pre'), [3]);
  assert.deepEqual(await ids('year=2010'), [1]);                          // year alone still works
  assert.equal((await get('/api/questions?exam=nope')).status, 400);
});

test('quiz preview and title follow the exam', async () => {
  assert.equal((await get('/api/quizzes/preview?exam=uppcs&stage=pre')).body.available, 2);
  const r = await fetch(base + '/api/quizzes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ exam: 'uppcs', stage: 'mains', size: 10 }) });
  const quiz = await r.json();
  assert.equal(r.status < 300, true, JSON.stringify(quiz));
  assert.equal(quiz.total, 2);
  assert.match((await get('/api/quizzes/' + quiz.id)).body.title, /UPPCS Mains$/);
});
