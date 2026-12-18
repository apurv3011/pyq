import express from 'express';
import fs from 'node:fs';
import path from 'node:path';

import { LATEST } from './sql.js';
import { mountAuth } from './auth.js';
import { mountProfile } from './profile.js';
import { mountQuiz } from './quiz.js';
import { mountPaper } from './paper.js';
import { mountForum, adminList } from './forum.js';
import { mountFriends } from './friends.js';
import { mountPublic, seoPage, fillIndex, siteOf } from './public.js';
import { examIndex, examCounts, examYears, sourceFilter } from './exams.js';

const KINDS = ['plain', 'match', 'statements', 'order', 'pairs', 'pairopts', 'assertion'];
const clamp = (n, lo, hi, d) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d);
const j = (s, d = null) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

const IMMUTABLE = 'public, max-age=31536000, s-maxage=31536000, immutable';
const SHARED_TTL = 10 * 60e3;
// lists that are the same for everyone and change only on import: the browser may reuse them for 5 minutes
const SHARED_CACHE = 'private, max-age=300, stale-while-revalidate=86400';

export function createApp(db, { webDist, singleUser = false, config = {}, mailer, fetchKeys } = {}) {
  const app = express();
  app.use(express.json({ limit: '100kb' }));
  mountAuth(app, db, { singleUser, config, mailer, fetchKeys });

  const q = (sql) => db.prepare(sql);

  function serialize(r, sources) {
    return {
      id: r.id, subject: r.subject_slug, topicId: r.topic_id, topic: r.topic_name,
      stem: r.stem, kind: r.kind, payload: j(r.payload, {}), options: j(r.options, []),
      answer: r.answer, accepted: j(r.accepted, []), explanation: r.explanation,
      notes: j(r.notes, []), quality: r.quality, sourcePage: r.source_page,
      bookmarked: !!r.bookmarked, sources: sources ?? [],
    };
  }

  const base = (uid) => `
    SELECT q.*, s.slug AS subject_slug, t.name AS topic_name,
           EXISTS(SELECT 1 FROM bookmarks b WHERE b.user_id = ${Number(uid)} AND b.question_id = q.id) AS bookmarked
    FROM questions q
    JOIN subjects s ON s.id = q.subject_id
    LEFT JOIN topics t ON t.id = q.topic_id`;

  async function sourcesFor(ids) {
    if (!ids.length) return new Map();
    const rows = await db.prepare(
      `SELECT question_id, board, stage, year, label FROM question_sources
       WHERE question_id IN (${ids.map(() => '?').join(',')}) ORDER BY year DESC`).all(...ids);
    const m = new Map();
    for (const r of rows) {
      if (!m.has(r.question_id)) m.set(r.question_id, []);
      m.get(r.question_id).push({ board: r.board, stage: r.stage, year: r.year, label: r.label });
    }
    return m;
  }

  app.get('/api/health', async (_req, res) => {
    res.json({ ok: true, questions: (await q('SELECT COUNT(*) n FROM questions').get()).n });
  });

  // question counts change only when questions are imported: kept for a few minutes per server instance
  let subjectsCache = null;
  app.get('/api/subjects', async (req, res) => {
    if (!subjectsCache || Date.now() - subjectsCache.at > SHARED_TTL) {
      subjectsCache = { at: Date.now(), rows: await q(`SELECT s.id, s.slug, s.name, COUNT(q.id) AS count
                FROM subjects s LEFT JOIN questions q ON q.subject_id = s.id
                GROUP BY s.id ORDER BY s.position`).all() };
    }
    res.setHeader('Cache-Control', SHARED_CACHE);
    res.json(subjectsCache.rows);
  });

  app.get('/api/subjects/:slug/topics', async (req, res) => {
    const uid = req.uid;
    const s = await q('SELECT id, slug, name FROM subjects WHERE slug = ?').get(req.params.slug);
    if (!s) return res.status(404).json({ error: 'subject not found' });
    // with exam / stage / year, a topic counts only the questions from those papers (Practice: "UPSC Polity, Preamble, 2019")
    const { exam, stage, year } = req.query;
    const sf = sourceFilter({ exam, stage, year }, exam ? await examIndex(db) : null);
    if (sf?.error) return res.status(400).json({ error: sf.error });
    const topics = await q(`SELECT t.id, t.group_name AS "group", t.name, COUNT(q.id) AS count
                      FROM topics t LEFT JOIN questions q ON q.topic_id = t.id${sf ? ` AND ${sf.sql}` : ''}
                      WHERE t.subject_id = ? GROUP BY t.id HAVING COUNT(q.id) > 0
                      ORDER BY t.group_name, t.id`).all(...(sf ? sf.p : []), s.id);
    const kinds = await q(`SELECT kind, COUNT(*) AS count FROM questions WHERE subject_id = ? GROUP BY kind`).all(s.id);
    const years = await q(`SELECT MIN(qs.year) AS min, MAX(qs.year) AS max FROM question_sources qs
                     JOIN questions q ON q.id = qs.question_id WHERE q.subject_id = ?`).get(s.id);
    res.json({ subject: s, topics, kinds, years });
  });

  app.get('/api/exams', async (req, res) => {
    // the pickers offer states only; ?all=1 adds the single exams (still accepted as filters, e.g. exam=uppcs)
    const list = await examCounts(db, req.query.subject ? String(req.query.subject) : '');   // subject: one slug or a comma list
    res.setHeader('Cache-Control', SHARED_CACHE);
    res.json(req.query.all === '1' ? list : list.filter((e) => e.group));
  });

  app.get('/api/exams/years', async (req, res) => {
    const r = await examYears(db, { exam: req.query.exam, stage: req.query.stage, subject: req.query.subject });
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r);
  });

  app.get('/api/questions', async (req, res) => {
    const uid = req.uid;
    const where = [], p = [];
    const { subject, topic, kind, year, board, search, status, exam, stage } = req.query;
    if (req.query.id) { where.push('q.id = ?'); p.push(Number(req.query.id)); }
    if (subject) {   // one slug or a comma list
      const ss = String(subject).split(',').map((x) => x.trim()).filter(Boolean);
      where.push(`s.slug IN (${ss.map(() => '?').join(',')})`); p.push(...ss);
    }
    if (topic) {   // one topic id or a comma list
      const ts = String(topic).split(',').map(Number).filter(Number.isInteger);
      if (!ts.length) return res.status(400).json({ error: 'bad topic' });
      where.push(`q.topic_id IN (${ts.map(() => '?').join(',')})`); p.push(...ts);
    }
    if (kind) {
      if (!KINDS.includes(String(kind))) return res.status(400).json({ error: 'bad kind' });
      where.push('q.kind = ?'); p.push(String(kind));
    }
    const sf = sourceFilter({ exam, stage, year }, exam ? await examIndex(db) : null);   // exam, stage and year of the same paper
    if (sf?.error) return res.status(400).json({ error: sf.error });
    if (sf) { where.push(sf.sql); p.push(...sf.p); }
    if (board) { where.push('EXISTS (SELECT 1 FROM question_sources x WHERE x.question_id = q.id AND x.board = ?)'); p.push(String(board)); }
    if (search) { where.push('(q.stem LIKE ? OR q.payload LIKE ? OR q.options LIKE ?)'); const l = `%${String(search)}%`; p.push(l, l, l); }
    if (status === 'bookmarked') where.push(`q.id IN (SELECT question_id FROM bookmarks WHERE user_id = ${uid})`);
    if (status === 'unattempted') where.push(`q.id NOT IN (SELECT question_id FROM attempts WHERE user_id = ${uid})`);
    if (status === 'wrong') where.push(`q.id IN (SELECT a.question_id FROM attempts a WHERE a.user_id = ${uid}
      AND a.id = (SELECT MAX(id) FROM attempts WHERE user_id = a.user_id AND question_id = a.question_id) AND a.is_correct = 0)`);
    if (req.query.hideCorrupt === '1') where.push("q.quality = 'ok'");
    const W = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const limit = clamp(parseInt(req.query.limit), 1, 100, 20);
    const offset = clamp(parseInt(req.query.offset), 0, 1e9, 0);
    const seed = parseInt(req.query.seed);
    // same order as (id * 7919 + seed * 104729) % 100003, but every product stays inside a 32-bit int: Postgres int4 overflows otherwise
    const order = Number.isFinite(seed)
      ? `ORDER BY (((q.id % 100003) * 7919 + ${((Math.abs(seed) % 100000) * 104729) % 100003}) % 100003)`
      : 'ORDER BY q.id';
    const total = (await db.prepare(`SELECT COUNT(*) AS n FROM questions q JOIN subjects s ON s.id = q.subject_id ${W}`).get(...p)).n;
    const rows = await db.prepare(`${base(uid)} ${W} ${order} LIMIT ? OFFSET ?`).all(...p, limit, offset);
    const src = await sourcesFor(rows.map(r => r.id));
    res.json({ total, limit, offset, items: rows.map(r => serialize(r, src.get(r.id))) });
  });

  app.get('/api/questions/:id', async (req, res) => {
    const uid = req.uid;
    const r = await db.prepare(`${base(uid)} WHERE q.id = ?`).get(Number(req.params.id));
    if (!r) return res.status(404).json({ error: 'not found' });
    res.json(serialize(r, (await sourcesFor([r.id])).get(r.id)));
  });

  app.post('/api/attempts', async (req, res) => {
    const uid = req.uid;
    const { questionId, selected, timeMs } = req.body ?? {};
    if (!Number.isInteger(questionId) || !Number.isInteger(selected) || selected < 0 || selected > 4)
      return res.status(400).json({ error: 'questionId and selected (0-4) are required integers' });
    const r = await q('SELECT answer, accepted FROM questions WHERE id = ?').get(questionId);
    if (!r) return res.status(404).json({ error: 'question not found' });
    const accepted = j(r.accepted, []);
    const isCorrect = selected === r.answer || accepted.includes(selected);
    await db.prepare('INSERT INTO attempts (user_id, question_id, selected, is_correct, time_ms) VALUES (?,?,?,?,?)')
      .run(uid, questionId, selected, isCorrect ? 1 : 0, Number.isInteger(timeMs) ? timeMs : null);
    res.status(201).json({ isCorrect, answer: r.answer, accepted });
  });

  app.get('/api/stats', async (req, res) => {
    const uid = req.uid;
    const LATEST_SQL = LATEST(uid);
    const totals = await db.prepare(`SELECT COUNT(*) AS attempted, COALESCE(SUM(is_correct),0) AS correct FROM (${LATEST_SQL})`).get();
    const bySubject = await db.prepare(`
      SELECT s.slug, s.name, COUNT(*) AS attempted, SUM(l.is_correct) AS correct
      FROM (${LATEST_SQL}) l JOIN questions q ON q.id = l.question_id JOIN subjects s ON s.id = q.subject_id
      GROUP BY s.id ORDER BY s.position`).all();
    const weakTopics = await db.prepare(`
      SELECT t.id AS topicId, t.name, s.slug AS subject, COUNT(*) AS attempted, SUM(l.is_correct) AS correct,
             ROUND(100.0 * SUM(l.is_correct) / COUNT(*), 1) AS accuracy
      FROM (${LATEST_SQL}) l JOIN questions q ON q.id = l.question_id
      JOIN topics t ON t.id = q.topic_id JOIN subjects s ON s.id = q.subject_id
      GROUP BY t.id, s.slug HAVING COUNT(*) >= 3 ORDER BY accuracy ASC, attempted DESC LIMIT 10`).all();
    const bookmarks = (await q(`SELECT COUNT(*) n FROM bookmarks WHERE user_id = ${uid}`).get()).n;
    res.json({ ...totals, bySubject, weakTopics, bookmarks });
  });

  app.get('/api/notes/:id', async (req, res) => {
    const uid = req.uid;
    const r = await q('SELECT body, updated_at FROM notes WHERE user_id = ? AND question_id = ?').get(uid, Number(req.params.id));
    res.json({ body: r?.body ?? '', updatedAt: r?.updated_at ?? null });
  });
  app.put('/api/notes/:id', async (req, res) => {
    const uid = req.uid;
    const body = typeof req.body?.body === 'string' ? req.body.body.slice(0, 5000) : null;
    if (body === null) return res.status(400).json({ error: 'body (string) required' });
    const id = Number(req.params.id);
    if (!await q('SELECT 1 FROM questions WHERE id = ?').get(id)) return res.status(404).json({ error: 'question not found' });
    if (!body.trim()) await q('DELETE FROM notes WHERE user_id = ? AND question_id = ?').run(uid, id);
    else await q(`INSERT INTO notes (user_id, question_id, body) VALUES (?,?,?)
            ON CONFLICT(user_id, question_id) DO UPDATE SET body = excluded.body, updated_at = CURRENT_TIMESTAMP`).run(uid, id, body);
    res.json({ ok: true });
  });

  app.put('/api/bookmarks/:id', async (req, res) => {
    const uid = req.uid;
    const id = Number(req.params.id);
    if (!await q('SELECT 1 FROM questions WHERE id = ?').get(id)) return res.status(404).json({ error: 'question not found' });
    await q('INSERT OR IGNORE INTO bookmarks (user_id, question_id) VALUES (?,?)').run(uid, id);
    res.json({ bookmarked: true });
  });
  app.delete('/api/bookmarks/:id', async (req, res) => {
    const uid = req.uid;
    await q('DELETE FROM bookmarks WHERE user_id = ? AND question_id = ?').run(uid, Number(req.params.id));
    res.json({ bookmarked: false });
  });

  mountProfile(app, db);
  const quiz = mountQuiz(app, db);
  mountPaper(app, db);
  mountForum(app, db, { admins: adminList(config.forumAdmins) });
  mountFriends(app, db, quiz);
  const pub = mountPublic(app, db);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'unknown endpoint' }));

  // Digital Asset Links: proves the Play Store app belongs to this site, so it opens full screen with no address bar
  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const prints = String(config.androidCertSha256 ?? '').split(/[\s,]+/).map((x) => x.trim().toUpperCase()).filter((x) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(x));
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json(prints.length ? [{
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: config.androidPackage || 'com.questionhour.app', sha256_cert_fingerprints: prints },
    }] : []);
  });

  // production: the same process serves the built frontend
  if (webDist && fs.existsSync(path.join(webDist, 'index.html'))) {
    // built files are named after their content, so a browser or CDN can keep them for a year;
    // index.html names the current ones, so it is always checked again (cheap: an ETag answer is a 304)
    app.use(express.static(webDist, {
      index: false,
      setHeaders(res, file) {
        res.setHeader('Cache-Control', /[\\/]assets[\\/]/.test(file) ? IMMUTABLE : 'public, max-age=86400');
      },
    }));
    app.use(async (req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
      try {
        // public question and browse pages go out with their own title, description and content filled in,
        // so search engines and link previews see them without running the app
        const page = await seoPage(pub, req.path, req.query, siteOf(req));
        if (!page) {
          res.setHeader('Cache-Control', 'no-cache');
          return res.sendFile(path.join(webDist, 'index.html'));
        }
        const index = fs.readFileSync(path.join(webDist, 'index.html'), 'utf8');   // a few KB; read each time so a rebuild is picked up
        if (page.notFound) {
          res.status(404).setHeader('Cache-Control', 'no-cache');
          return res.type('html').send(index.replace('</head>', '<meta name="robots" content="noindex" />\n</head>'));
        }
        res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400');
        res.type('html').send(fillIndex(index, page));
      } catch (e) { next(e); }
    });
  }

  app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'internal error' }); });
  return app;
}
