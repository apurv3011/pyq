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
  await src.run(6, 'U.P. R.O./A.R.O', 'Mains', 2016, '');   // another UP commission exam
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
  for (const b of ['UPSC CDS', 'CDS']) assert.equal(examOf(b)?.slug, 'cds', b);
  for (const b of ['UPSC CAPF', 'CAPF']) assert.equal(examOf(b)?.slug, 'capf', b);
  assert.equal(examOf('UPSC CSE')?.slug, 'upsc');
  assert.equal(examOf('Uttrakhand P.C.S')?.slug, 'uk-pcs');
  assert.equal(examOf('Unknown'), null);
});

test('exam list counts distinct questions per exam and stage', async () => {
  const all = (await get('/api/exams?all=1')).body;
  const up = all.find((e) => e.slug === 'uppcs');
  assert.deepEqual(up, { slug: 'uppcs', name: 'UPPCS', count: 3, pre: 2, mains: 2 });
  assert.deepEqual(all.find((e) => e.slug === 'bpsc'), { slug: 'bpsc', name: 'BPSC', count: 1, pre: 1, mains: 0 });
  assert.ok(!all.some((e) => e.name === 'Unknown'));
  assert.equal((await get('/api/exams?all=1&subject=history')).body.find((e) => e.slug === 'uppcs').count, 1);
});

test('practice filters by exam, stage and year of the same paper', async () => {
  assert.deepEqual(await ids('exam=uppcs'), [1, 2, 5]);
  assert.deepEqual(await ids('exam=uppcs&stage=mains'), [1, 2]);
  assert.deepEqual(await ids('exam=uppcs&subject=polity&stage=pre'), [1]);
  assert.deepEqual(await ids('exam=uppcs&year=2015&stage=mains'), [2]);   // Q1 was Pre in 2015, Mains in 2010
  assert.deepEqual(await ids('exam=bpsc&stage=pre'), [3]);
  assert.deepEqual(await ids('exam=uppcs&subject=polity,history'), [1, 2, 5]);   // several subjects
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

test('several exams at once: union of their questions, counts per subject list', async () => {
  assert.deepEqual(await ids('exam=uppcs,bpsc'), [1, 2, 3, 5]);
  assert.deepEqual(await ids('exam=uppcs,bpsc&stage=pre'), [1, 3, 5]);
  assert.equal((await get('/api/quizzes/preview?exam=uppcs,upsc')).body.available, 4);
  const r = await fetch(base + '/api/quizzes', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ exam: ['uppcs', 'bpsc'], stage: 'pre', size: 10, replace: true }) });
  const quiz = await r.json();
  assert.equal(quiz.total, 3);
  assert.match((await get('/api/quizzes/' + quiz.id)).body.title, /UPPCS \+ BPSC Prelims$/);
  const both = (await get('/api/exams?all=1&subject=polity,history')).body;
  assert.equal(both.find((e) => e.slug === 'uppcs').count, 3);
  assert.equal((await get('/api/exams?all=1&subject=polity')).body.find((e) => e.slug === 'uppcs').count, 2);
});

test('a state covers every exam of its commission, Prelims and Mains', async () => {
  const all = (await get('/api/exams')).body;
  const up = all.find((e) => e.slug === 'up-all');
  assert.equal(all[0].slug, 'up-all');                                   // groups are listed first
  assert.deepEqual(up, { slug: 'up-all', name: 'Uttar Pradesh (UPPSC)', count: 4, pre: 2, mains: 3, group: true, members: ['uppcs', 'up-roaro'] });
  assert.deepEqual(all.find((e) => e.slug === 'bihar-all')?.members, ['bpsc']);   // a state with one exam is still listed
  assert.deepEqual(all.filter((e) => e.group).map((e) => e.slug), ['up-all', 'bihar-all', 'upsc-all']);   // states with questions only
  assert.ok(!all.some((e) => e.slug === 'mp-all'));
  assert.deepEqual(await ids('exam=up-all'), [1, 2, 5, 6]);
  assert.deepEqual(await ids('exam=up-all&stage=mains'), [1, 2, 6]);
  assert.deepEqual(await ids('exam=up-all&subject=history'), [5, 6]);
  assert.equal((await get('/api/quizzes/preview?exam=up-all')).body.available, 4);
});

test('years for an exam choice, and a quiz on one paper', async () => {
  assert.deepEqual((await get('/api/exams/years?exam=uppcs')).body, [{ year: 2015, count: 2 }, { year: 2012, count: 1 }, { year: 2010, count: 1 }]);
  assert.deepEqual((await get('/api/exams/years?exam=uppcs&stage=mains')).body, [{ year: 2015, count: 1 }, { year: 2010, count: 1 }]);
  assert.deepEqual((await get('/api/exams/years?exam=uppcs&subject=history')).body, [{ year: 2012, count: 1 }]);
  assert.equal((await get('/api/exams/years')).body.map((y) => y.year).join(), '2020,2019,2016,2015,2012,2010');   // all exams; Unknown (no year) left out
  assert.equal((await get('/api/exams/years?exam=nope')).status, 400);
  assert.equal((await get('/api/quizzes/preview?exam=uppcs&stage=mains&year=2015')).body.available, 1);
  const r = await fetch(base + '/api/quizzes', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ exam: 'uppcs', stage: 'mains', year: '2015', size: 10, replace: true }) });
  const quiz = await r.json();
  assert.equal(quiz.total, 1);
  assert.match((await get('/api/quizzes/' + quiz.id)).body.title, /UPPCS Mains 2015$/);
});

test('the exam list offers the states only', async () => {
  const list = (await get('/api/exams')).body;
  assert.ok(list.length > 0 && list.every((e) => e.group));
  assert.deepEqual(list.map((e) => e.slug), ['up-all', 'bihar-all', 'upsc-all']);
});

test('shuffled practice works with any seed (no 32-bit overflow on PostgreSQL)', async () => {
  for (const seed of [0, 1, 50000, 99999, 123456789]) {
    const r = await get(`/api/questions?seed=${seed}&limit=50`);
    assert.equal(r.status, 200, `seed ${seed}`);
    assert.deepEqual(r.body.items.map((x) => x.id).sort(), [1, 2, 3, 4, 5, 6]);
  }
  const a = (await get('/api/questions?seed=99999&limit=50')).body.items.map((x) => x.id);
  const b = (await get('/api/questions?seed=99999&limit=50')).body.items.map((x) => x.id);
  assert.deepEqual(a, b);   // same seed, same order
});
