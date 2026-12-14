import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { newDb } from './helpers.js';
import { migrate } from '../src/migrate.js';
import { createApp } from '../src/app.js';

let server, base, db;
before(async () => {
  db = await newDb();
  await migrate(db);
  await db.exec(`INSERT INTO subjects (id, slug, name, position) VALUES (1,'polity','Polity',0),(2,'history','History',1)`);
  await db.exec(`INSERT INTO topics (id, subject_id, name, origin) VALUES (1,1,'Preamble','t'),(2,2,'Mauryas','t')`);
  const ins = db.prepare(`INSERT INTO questions (id, subject_id, topic_id, stem, kind, payload, options, answer, accepted, source_hash, origin)
                          VALUES (?,?,?,?,?,?,?,?,?,?,'t')`);
  await ins.run(1, 1, 1, 'Who wrote the Preamble draft?', 'plain', '{}', '["A","B","C","D"]', 2, '[]', 'h1');
  await ins.run(2, 1, 1, 'Match the following', 'match', '{"m":{"h":["List-I","List-II"],"l":[["A","x"]],"r":[["1","y"]]}}', '["A-1","A-2","A-3","A-4"]', 0, '[1]', 'h2');
  await ins.run(3, 2, 2, 'Ashoka edict?', 'plain', '{}', '["a","b","c","d"]', 1, '[]', 'h3');
  await db.exec(`INSERT INTO question_sources (question_id, board, stage, year, label) VALUES (1,'UPPCS','Pre',2010,'x'),(3,'BPSC','',2018,'y')`);
  server = createApp(db, { singleUser: true }).listen(0);
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());
const get = async (p) => (await fetch(base + p)).json();
const send = (p, method, body) => fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('subjects with counts', async () => {
  const s = await get('/api/subjects');
  assert.deepEqual(s.map(x => [x.slug, x.count]), [['polity', 2], ['history', 1]]);
});
test('topics, kinds and years for a subject', async () => {
  const r = await get('/api/subjects/polity/topics');
  assert.equal(r.topics[0].name, 'Preamble');
  assert.ok(r.kinds.find(k => k.kind === 'match'));
  assert.equal((await fetch(base + '/api/subjects/nope/topics')).status, 404);
});
test('topics counted for a chosen year, and several topics at once', async () => {
  assert.equal((await get('/api/subjects/polity/topics')).topics[0].count, 2);
  assert.deepEqual((await get('/api/subjects/polity/topics?year=2010')).topics.map((t) => [t.name, t.count]), [['Preamble', 1]]);
  assert.deepEqual((await get('/api/subjects/polity/topics?year=2018')).topics, []);
  assert.equal((await fetch(base + '/api/subjects/polity/topics?exam=nope')).status, 400);
  assert.equal((await get('/api/questions?topic=1,2')).total, 3);
  assert.equal((await get('/api/questions?topic=1&year=2010')).total, 1);
  assert.equal((await fetch(base + '/api/questions?topic=x')).status, 400);
});
test('question filters and structured payload', async () => {
  const r = await get('/api/questions?subject=polity&kind=match');
  assert.equal(r.total, 1);
  assert.equal(r.items[0].payload.m.l[0][1], 'x');
  assert.equal((await get('/api/questions?year=2018')).items[0].id, 3);
  assert.equal((await get('/api/questions?board=UPPCS')).total, 1);
  assert.equal((await get('/api/questions?search=Ashoka')).total, 1);
  assert.equal((await fetch(base + '/api/questions?kind=bogus')).status, 400);
});
test('seeded order is stable and paginates', async () => {
  const a = await get('/api/questions?seed=5&limit=2');
  const b = await get('/api/questions?seed=5&limit=2');
  assert.deepEqual(a.items.map(i => i.id), b.items.map(i => i.id));
  const rest = await get('/api/questions?seed=5&limit=2&offset=2');
  assert.equal(a.items.length + rest.items.length, 3);
});
test('attempts are graded on the server, accepted alternatives count', async () => {
  let r = await (await send('/api/attempts', 'POST', { questionId: 1, selected: 0 })).json();
  assert.equal(r.isCorrect, false);
  r = await (await send('/api/attempts', 'POST', { questionId: 2, selected: 1 })).json();
  assert.equal(r.isCorrect, true);
  assert.equal((await send('/api/attempts', 'POST', { questionId: 1, selected: 'x' })).status, 400);
  assert.equal((await send('/api/attempts', 'POST', { questionId: 99, selected: 0 })).status, 404);
});
test('status=wrong, stats, notes and bookmarks', async () => {
  assert.equal((await get('/api/questions?status=wrong')).items[0].id, 1);
  assert.equal((await get('/api/questions?status=unattempted')).total, 1);
  const st = await get('/api/stats');
  assert.equal(st.attempted, 2); assert.equal(st.correct, 1);
  await send('/api/notes/1', 'PUT', { body: 'Drafted by B.N. Rau' });
  assert.equal((await get('/api/notes/1')).body, 'Drafted by B.N. Rau');
  await send('/api/bookmarks/3', 'PUT');
  assert.equal((await get('/api/questions?status=bookmarked')).items[0].bookmarked, true);
  await fetch(base + '/api/bookmarks/3', { method: 'DELETE' });
  assert.equal((await get('/api/questions?status=bookmarked')).total, 0);
});
