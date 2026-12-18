import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { newDb } from './helpers.js';
import { migrate } from '../src/migrate.js';
import { createApp } from '../src/app.js';
import { slugify, setSiteUrl } from '../src/public.js';

// a stand-in for the built index.html, with the same markers the real one has
const INDEX = `<!doctype html><html><head>
<title>QuestionHour – home</title>
<meta name="description" content="home description" />
<link rel="canonical" href="https://example.test/" />
<meta property="og:title" content="home" /><meta property="og:description" content="home" /><meta property="og:url" content="https://example.test/" />
<meta name="twitter:title" content="home" /><meta name="twitter:description" content="home" />
</head><body><div id="root">
  <main><h1>QuestionHour</h1><p>fallback</p></main>
</div><script type="module" src="/assets/x.js"></script></body></html>`;

let server, base, db, dist;
before(async () => {
  setSiteUrl('https://example.test');
  dist = fs.mkdtempSync(path.join(os.tmpdir(), 'qh-dist-'));
  fs.writeFileSync(path.join(dist, 'index.html'), INDEX);
  db = await newDb();
  await migrate(db);
  await db.exec(`INSERT INTO subjects (id, slug, name, position) VALUES (1,'polity','Polity',0),(2,'history','History',1)`);
  await db.exec(`INSERT INTO topics (id, subject_id, name, origin) VALUES (1,1,'Finance Commission','t'),(2,2,'Mauryas','t')`);
  const ins = db.prepare(`INSERT INTO questions (id, subject_id, topic_id, stem, kind, payload, options, answer, accepted, explanation, quality, source_hash, origin)
                          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'t')`);
  await ins.run(1, 1, 1, 'Which Article provides for the Finance Commission?', 'plain', '{}', '["Article 270","Article 280","Article 112","Article 324"]', 1, '[]', 'Article 280 <b>sets it up</b>.', 'ok', 'h1');
  await ins.run(2, 1, 1, 'Match the following', 'match', '{"m":{"h":["List-I","List-II"],"l":[["A","x"]],"r":[["1","y"]]}}', '["A-1","A-2","A-3","A-4"]', 0, '[]', null, 'ok', 'h2');
  await ins.run(3, 2, 2, 'Ashoka edict?', 'plain', '{}', '["a","b","c","d"]', 1, '[]', null, 'corrupt', 'h3');
  await db.exec(`INSERT INTO question_sources (question_id, board, stage, year, label) VALUES (1,'UPPCS','Pre',2019,'x')`);
  server = createApp(db, { webDist: dist }).listen(0);   // not single-user: these pages must work logged out
  base = `http://localhost:${server.address().port}`;
});
after(() => { server.close(); setSiteUrl(''); fs.rmSync(dist, { recursive: true, force: true }); });
const get = (p) => fetch(base + p);

test('slugs are short, lowercase and url-safe', () => {
  assert.equal(slugify('Which Article of the Constitution provides for the Finance Commission?'), 'which-article-of-the-constitution-provides-for-the-finance');
  assert.equal(slugify('“Swadeshi” & Boycott — 1905!', 5), 'swadeshi-boycott-1905');
  assert.equal(slugify('???'), 'question');
});

test('public question JSON works without logging in', async () => {
  assert.equal((await get('/api/questions/1')).status, 401);   // the private API still needs a login
  const r = await get('/api/public/q/1');
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.question.answer, 1);
  assert.equal(d.path, '/q/1-which-article-provides-for-the-finance-commission');
  assert.equal(d.topicPath, '/pyq/polity/1-finance-commission');
  assert.deepEqual(d.related.map((x) => x.id), [2]);
  assert.equal(d.next.id, 2);
  assert.equal(d.prev, null);
  assert.equal((await get('/api/public/q/999')).status, 404);
  assert.equal((await get('/api/public/q/abc')).status, 404);
});

test('public subject and topic listings', async () => {
  assert.deepEqual((await (await get('/api/public/subjects')).json()).map((s) => [s.slug, Number(s.count)]), [['polity', 2], ['history', 1]]);
  const s = await (await get('/api/public/subjects/polity')).json();
  assert.deepEqual(s.topics.map((t) => [t.name, t.count, t.path]), [['Finance Commission', 2, '/pyq/polity/1-finance-commission']]);
  const t = await (await get('/api/public/subjects/polity/topics/1')).json();
  assert.equal(t.total, 2);
  assert.equal(t.questions[0].source, 'UPPCS 2019');
  assert.equal((await get('/api/public/subjects/history/topics/1')).status, 404);   // topic belongs to another subject
});

test('question page is served with its own title, description, content and structured data', async () => {
  const r = await get('/q/1-anything');
  assert.equal(r.status, 200);
  const h = await r.text();
  assert.match(h, /<title>Which Article provides for the Finance Commission\? – Finance Commission PYQ \(UPPCS 2019 Pre\)<\/title>/);
  assert.match(h, /<meta name="description" content="Which Article provides for the Finance Commission\? Answer: Article 280\./);
  assert.match(h, /<link rel="canonical" href="https:\/\/example.test\/q\/1-which-article-provides-for-the-finance-commission"/);
  assert.match(h, /<details><summary>Show answer<\/summary><p><b>Answer:<\/b> B\. Article 280<\/p>/);
  assert.match(h, /Article 280 &lt;b&gt;sets it up&lt;\/b&gt;/, 'question text is escaped');
  assert.match(h, /"@type":"Quiz"/);
  assert.doesNotMatch(h, /fallback/, 'the generic fallback is replaced');
  assert.match(h, /<script type="module" src="\/assets\/x.js">/, 'the app still loads');
});

test('corrupt questions are noindex and left out of the sitemap; unknown ones are 404', async () => {
  assert.match(await (await get('/q/3')).text(), /<meta name="robots" content="noindex"/);
  const missing = await get('/q/999-nope');
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /noindex/);
  const xml = await (await get('/sitemap-questions.xml')).text();
  assert.match(xml, /<loc>https:\/\/example.test\/q\/1-which-article-provides-for-the-finance-commission<\/loc>/);
  assert.match(xml, /\/q\/2-match-the-following/);
  assert.doesNotMatch(xml, /\/q\/3-/);
});

test('browse pages and topic sitemap', async () => {
  assert.match(await (await get('/pyq')).text(), /<a href="\/pyq\/polity">Polity<\/a> — 2 questions/);
  assert.match(await (await get('/pyq/polity')).text(), /<a href="\/pyq\/polity\/1-finance-commission">Finance Commission<\/a>/);
  const t = await (await get('/pyq/polity/1-finance-commission')).text();
  assert.match(t, /<title>Finance Commission – Polity PYQs \| UPPCS, BPSC<\/title>/);
  assert.match(t, /\(UPPCS 2019\)/);
  assert.equal((await get('/pyq/polity/1-finance-commission?page=9')).status, 404);
  assert.equal((await get('/pyq/nope')).status, 404);
  const xml = await (await get('/sitemap-topics.xml')).text();
  for (const p of ['/pyq', '/pyq/polity', '/pyq/history', '/pyq/polity/1-finance-commission']) assert.match(xml, new RegExp(`<loc>https://example.test${p}</loc>`));
});

test('other pages still get the plain app page', async () => {
  const h = await (await get('/profile')).text();
  assert.match(h, /fallback/);
  assert.match(h, /<title>QuestionHour – home<\/title>/);
});

test('assetlinks.json lists the Play app fingerprints from config, and is empty without them', async () => {
  const fp = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0')).join(':');
  for (const [prints, want] of [['', 0], ['nonsense', 0], [`${fp}, ${fp.toUpperCase()}`, 2]]) {
    const db = await newDb(); await migrate(db);
    const srv = createApp(db, { config: { androidCertSha256: prints } }).listen(0);
    const r = await fetch(`http://localhost:${srv.address().port}/.well-known/assetlinks.json`);
    const body = await r.json();
    srv.close();
    assert.equal(r.status, 200);
    assert.equal(body.length ? body[0].target.sha256_cert_fingerprints.length : 0, want);
    if (want) { assert.equal(body[0].target.package_name, 'com.questionhour.app'); assert.equal(body[0].target.sha256_cert_fingerprints[0], fp.toUpperCase()); }
  }
});
