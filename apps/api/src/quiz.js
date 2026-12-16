import { LATEST, NOTEBOOK, GRADABLE } from './sql.js';
import { readQuestions } from './qread.js';
import { tx } from './db.js';
import { streaks, activeDays } from './profile.js';
import { examIndex, examLabel, sourceFilter } from './exams.js';

const j = (s, d = null) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const KINDS = ['plain', 'match', 'statements', 'order', 'pairs', 'pairopts', 'assertion'];
const list = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v ? v.split(',') : []);
const MARK = 2, PENALTY = 0.66, SECONDS_PER_Q = 72; // Prelims: 2 marks, 1/3 deducted, 120 min for 100 questions
const utc = (s) => Date.parse(String(s).replace(' ', 'T') + 'Z');
const tzOf = (req) => { const n = parseInt(req.query.tz); return Number.isFinite(n) && n >= -720 && n <= 840 ? n : 0; };

/** WHERE fragment shared by quiz creation and its preview */
export function pool(input, exams = null) {
  const where = [GRADABLE], p = [];
  const subjects = list(input.subjects).map(String);
  const topics = list(input.topics).map(Number).filter(Number.isInteger);
  if (subjects.length) { where.push(`s.slug IN (${subjects.map(() => '?').join(',')})`); p.push(...subjects); }
  if (topics.length) { where.push(`q.topic_id IN (${topics.map(() => '?').join(',')})`); p.push(...topics); }
  if (input.kind) {
    if (!KINDS.includes(String(input.kind))) return { error: 'bad kind' };
    where.push('q.kind = ?'); p.push(String(input.kind));
  }
  const year = Number(input.year) > 0 ? Number(input.year) : undefined;
  const sf = exams ? sourceFilter({ exam: input.exam, stage: input.stage, year }, exams) : null;
  if (sf?.error) return { error: sf.error };
  if (sf) { where.push(sf.sql); p.push(...sf.p); }
  return { where: where.join(' AND '), p, subjects, topics, exam: examLabel({ exam: input.exam, stage: input.stage, year }, exams) };
}

export function bucket(acc) { return acc >= 0.75 ? 'strong' : acc >= 0.5 ? 'average' : 'weak'; }

export function mountQuiz(app, db) {
  const q = (sql) => db.prepare(sql);
  const row = async (uid, id) => await q('SELECT * FROM quiz_sessions WHERE id = ? AND user_id = ?').get(id, uid);
  const summary = (s) => {
    const ids = j(s.question_ids, []), ans = j(s.answers, {});
    return { id: s.id, kind: s.kind, challengeId: s.challenge_id ?? null, mode: s.mode, negative: !!s.negative, endsAt: s.ends_at, title: s.title, status: s.status, total: ids.length, answered: Object.keys(ans).length };
  };
  const active = async (uid) => await q(`SELECT * FROM quiz_sessions WHERE user_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1`).get(uid);
  const notebookCount = async (uid) => (await q(`SELECT COUNT(*) n FROM questions q WHERE ${GRADABLE} AND q.id IN (${NOTEBOOK(uid)})`).get()).n;

  /** grade an exam / record skips, close the session */
  async function finalize(uid, s) {
    const ids = j(s.question_ids, []), ans = j(s.answers, {});
    await tx(db, async () => {
      for (const id of ids) {
        if (id in ans && ans[id][1] === null) { // exam: selection recorded, not graded yet
          const r = await q('SELECT answer, accepted FROM questions WHERE id = ?').get(id);
          const ok = ans[id][0] === r.answer || j(r.accepted, []).includes(ans[id][0]);
          ans[id] = [ans[id][0], ok];
          await q('INSERT INTO attempts (user_id, question_id, selected, is_correct) VALUES (?,?,?,?)').run(uid, id, ans[id][0], ok ? 1 : 0);
        } else if (!(id in ans)) await q('INSERT INTO skips (user_id, question_id) VALUES (?,?)').run(uid, id);
      }
      await q(`UPDATE quiz_sessions SET answers = ?, status = 'finished', finished_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(JSON.stringify(ans), s.id);
    });
    return await row(uid, s.id);
  }
  /** an exam whose time ran out is submitted automatically */
  const load = async (uid, id) => {
    const s = await row(uid, id);
    if (s && s.status === 'active' && s.mode === 'exam' && s.ends_at && Date.parse(s.ends_at) <= Date.now()) return await finalize(uid, s);
    return s;
  };

  function result(s) {
    const ids = j(s.question_ids, []), ans = j(s.answers, {});
    const correct = ids.filter((id) => ans[id]?.[1] === true).length;
    const answered = ids.filter((id) => id in ans).length;
    const wrong = answered - correct;
    const out = { total: ids.length, correct, wrong, skipped: ids.length - answered,
      accuracy: ids.length ? Math.round((100 * correct) / ids.length) : 0, mode: s.mode, negative: !!s.negative };
    if (s.mode === 'exam') {
      out.marks = Math.round((correct * MARK - (s.negative ? wrong * PENALTY : 0)) * 100) / 100;
      out.maxMarks = ids.length * MARK;
      if (s.finished_at) out.timeUsedSec = Math.min(Math.max(0, Math.round((utc(s.finished_at) - utc(s.created_at)) / 1000)), ids.length * SECONDS_PER_Q);
      out.timeLimitSec = ids.length * SECONDS_PER_Q;
    }
    return out;
  }

  async function start({ uid, kind, mode = 'practice', negative = false, title, ids, replace, challengeId = null }, res) {
    if (!ids.length) return res.status(400).json({ error: 'no questions match these choices' });
    const cur = await active(uid);
    if (cur && !replace) return res.status(409).json({ error: 'quiz_in_progress', active: summary(cur) });
    const endsAt = mode === 'exam' ? new Date(Date.now() + ids.length * SECONDS_PER_Q * 1000).toISOString() : null;
    const id = await tx(db, async () => {
      if (cur) await q(`UPDATE quiz_sessions SET status = 'discarded', updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(cur.id);
      return (await q('INSERT INTO quiz_sessions (user_id, kind, mode, negative, ends_at, title, question_ids, challenge_id) VALUES (?,?,?,?,?,?,?,?)')
        .run(uid, kind, mode, negative ? 1 : 0, endsAt, title, JSON.stringify(ids), challengeId)).lastInsertRowid;
    });
    res.status(201).json({ id: Number(id), total: ids.length });
  }

  // ---------------------------------------------------------------- dashboard
  app.get('/api/home', async (req, res) => {
    const uid = req.uid;
    const tz = tzOf(req);
    const slug = req.query.subject ? String(req.query.subject) : null;
    // the subject is matched in each query, so none of them waits for another: every query costs a round trip to the database
    const SJ = slug ? ' AND q.subject_id = (SELECT id FROM subjects WHERE slug = ?)' : '';
    const sp = slug ? [slug] : [];
    const off = `${tz >= 0 ? '+' : '-'}${Math.abs(tz)} minutes`;

    const [sub, cur, takeRow, mistakes, topicRows, perDayRows, solvedRow, acc, days, recentRows, user, bookmarks] = await Promise.all([
      slug ? q('SELECT id, name FROM subjects WHERE slug = ?').get(slug) : null,
      active(uid),
      q(`SELECT COUNT(*) n FROM questions q WHERE ${GRADABLE}${SJ}`).get(...sp),
      notebookCount(uid),
      q(`SELECT t.id, t.name, s.slug AS subject, COUNT(*) AS attempted, SUM(l.is_correct) AS correct
        FROM (${LATEST(uid)}) l JOIN questions q ON q.id = l.question_id JOIN topics t ON t.id = q.topic_id JOIN subjects s ON s.id = q.subject_id
        WHERE 1 = 1${SJ} GROUP BY t.id, s.slug`).all(...sp),
      // last 7 local days of answers
      q(`SELECT date(a.created_at, ?) AS d, COUNT(*) AS c, SUM(a.is_correct) AS ok FROM attempts a
        JOIN questions q ON q.id = a.question_id
        WHERE a.user_id = ${uid} AND a.created_at >= datetime('now', '-9 days')${SJ} GROUP BY d`).all(off, ...sp),
      q(`SELECT COUNT(DISTINCT a.question_id) n FROM attempts a JOIN questions q ON q.id = a.question_id
        WHERE a.user_id = ${uid} AND a.is_correct = 1${SJ}`).get(...sp),
      q(`SELECT COUNT(*) a, COALESCE(SUM(l.is_correct), 0) c FROM (${LATEST(uid)}) l JOIN questions q ON q.id = l.question_id WHERE 1 = 1${SJ}`).get(...sp),
      activeDays(db, uid, tz),
      q(`SELECT * FROM quiz_sessions WHERE user_id = ? AND status = 'finished' ORDER BY id DESC LIMIT 4`).all(uid),
      q('SELECT name FROM users WHERE id = ?').get(uid),
      q('SELECT COUNT(*) n FROM bookmarks WHERE user_id = ?').get(uid),
    ]);
    const take = takeRow.n;

    const scored = topicRows.filter((t) => t.attempted >= 3).map((t) => ({ topicId: t.id, name: t.name, subject: t.subject, attempted: t.attempted, accuracy: Math.round((100 * t.correct) / t.attempted) }));
    const focus = [...scored].sort((a, b) => a.accuracy - b.accuracy || b.attempted - a.attempted).slice(0, 3);
    const weakCount = scored.filter((t) => t.accuracy < 50).length;
    const preview = [...topicRows].sort((a, b) => b.attempted - a.attempted).slice(0, 8)
      .map((t) => (t.attempted < 3 ? 'learning' : bucket(t.correct / t.attempted)));
    while (preview.length < 8) preview.push('unseen');

    const perDay = new Map(perDayRows.map((r) => [r.d, r]));
    const now = new Date(Date.now() + tz * 60000);
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const daily = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today - (6 - i) * 864e5), key = d.toISOString().slice(0, 10), r = perDay.get(key);
      return { date: key, label: d.toLocaleString('en', { weekday: 'short', timeZone: 'UTC' }), count: r?.c ?? 0, correct: r?.ok ?? 0, today: i === 6 };
    });

    const solved = solvedRow.n;
    const st = streaks(days, tz);

    const recent = recentRows
      .map((s) => { const r = result(s); return { id: s.id, kind: s.kind, challengeId: s.challenge_id ?? null, mode: s.mode, title: s.title, correct: r.correct, total: r.total, marks: r.marks, at: s.finished_at }; });

    res.json({
      name: user.name,
      subject: sub ? { id: sub.id, name: sub.name } : null,
      active: cur ? summary(cur) : null,
      take: { available: take },
      smart: { queued: mistakes },
      notebook: { count: mistakes },
      bookmarks: { count: bookmarks.n },
      heatmap: { preview, weak: weakCount },
      streak: st.current,
      daily,
      stats: { solved, total: take, accuracy: acc.a ? Math.round((100 * acc.c) / acc.a) : null, answeredToday: daily[6].count },
      focus,
      recent,
    });
  });

  // ---------------------------------------------------------------- quizzes
  app.get('/api/quizzes/preview', async (req, res) => {
    const uid = req.uid;
    const f = pool(req.query, await examIndex(db));
    if (f.error) return res.status(400).json({ error: f.error });
    const r = await q(`SELECT COUNT(*) AS available,
        SUM(CASE WHEN NOT EXISTS (SELECT 1 FROM attempts a WHERE a.user_id = ${uid} AND a.question_id = q.id)
                  AND q.id NOT IN (${NOTEBOOK(uid)}) THEN 1 ELSE 0 END) AS unattempted,
        SUM(CASE WHEN q.id IN (${NOTEBOOK(uid)}) THEN 1 ELSE 0 END) AS toFix
      FROM questions q JOIN subjects s ON s.id = q.subject_id WHERE ${f.where}`).get(...f.p);
    res.json({ available: r.available, unattempted: r.unattempted ?? 0, toFix: r.toFix ?? 0 });
  });

  app.get('/api/quizzes/active', async (req, res) => {
    const uid = req.uid;
    const c = await active(uid);
    const fresh = c ? await load(uid, c.id) : null;
    res.json(fresh && fresh.status === 'active' ? summary(fresh) : null);
  });

  app.post('/api/quizzes', async (req, res) => {
    const uid = req.uid;
    const b = req.body ?? {};
    const f = pool(b, await examIndex(db));
    if (f.error) return res.status(400).json({ error: f.error });
    const size = Math.min(150, Math.max(1, parseInt(b.size) || 10));
    const mode = b.mode === 'exam' ? 'exam' : 'practice';
    const ids = (await q(`SELECT q.id FROM questions q JOIN subjects s ON s.id = q.subject_id WHERE ${f.where}
      ORDER BY CASE WHEN q.id IN (${NOTEBOOK(uid)}) OR NOT EXISTS (SELECT 1 FROM attempts a WHERE a.user_id = ${uid} AND a.question_id = q.id)
                    THEN 0 ELSE 1 END, RANDOM() LIMIT ?`).all(...f.p, size)).map((r) => r.id);
    const prefix = mode === 'exam' ? 'Exam' : 'Quiz';
    let title = `${prefix} · All subjects`;
    if (f.subjects.length === 1) {
      const s = await q('SELECT name FROM subjects WHERE slug = ?').get(f.subjects[0]);
      title = `${prefix} · ${s?.name ?? f.subjects[0]}`;
      if (f.topics.length === 1) { const t = await q('SELECT name FROM topics WHERE id = ?').get(f.topics[0]); if (t) title = `${prefix} · ${t.name}`; }
    } else if (f.subjects.length > 1) title = `${prefix} · ${f.subjects.length} subjects`;
    if (f.exam) title += ` · ${f.exam}`;
    await start({ uid, kind: 'quiz', mode, negative: mode === 'exam' && b.negative === true, title, ids, replace: b.replace === true }, res);
  });

  app.post('/api/quizzes/smart', async (req, res) => {
    const uid = req.uid;
    const size = Math.min(50, Math.max(1, parseInt(req.body?.size) || 10));
    const ids = (await q(`SELECT q.id,
        (SELECT COUNT(*) FROM attempts a WHERE a.user_id = ${uid} AND a.question_id = q.id AND a.is_correct = 0)
          + (SELECT COUNT(*) FROM skips k WHERE k.user_id = ${uid} AND k.question_id = q.id) AS misses,
        MAX(COALESCE((SELECT MAX(created_at) FROM attempts WHERE user_id = ${uid} AND question_id = q.id), ''),
            COALESCE((SELECT MAX(created_at) FROM skips WHERE user_id = ${uid} AND question_id = q.id), '')) AS last
      FROM questions q WHERE ${GRADABLE} AND q.id IN (${NOTEBOOK(uid)})
      ORDER BY misses DESC, last ASC LIMIT ?`).all(size)).map((r) => r.id);
    if (!ids.length) return res.status(400).json({ error: 'Smart Quiz unlocks once you get a question wrong' });
    const mode = req.body?.mode === 'exam' ? 'exam' : 'practice';
    await start({ uid, kind: 'smart', mode, negative: mode === 'exam' && req.body?.negative === true,
      title: `${mode === 'exam' ? 'Smart Exam' : 'Smart Quiz'} · Fix your mistakes`, ids, replace: req.body?.replace === true }, res);
  });

  app.get('/api/quizzes/:id', async (req, res) => {
    const uid = req.uid;
    const s = await load(uid, Number(req.params.id));
    if (!s) return res.status(404).json({ error: 'quiz not found' });
    const ids = j(s.question_ids, []), ans = j(s.answers, {});
    // practice: hide what you haven't answered; exam: hide everything until it is submitted
    const hide = new Set(s.status !== 'active' ? [] : s.mode === 'exam' ? ids : ids.filter((id) => !(id in ans)));
    const out = { ...summary(s), serverNow: new Date().toISOString(), answers: ans, questions: await readQuestions(db, uid, ids, { hideAnswers: hide }) };
    if (s.status === 'finished') out.result = result(s);
    res.json(out);
  });

  app.put('/api/quizzes/:id/answer', async (req, res) => {
    const uid = req.uid;
    const s = await load(uid, Number(req.params.id));
    if (!s) return res.status(404).json({ error: 'quiz not found' });
    if (s.status !== 'active') return res.status(409).json({ error: s.mode === 'exam' ? 'time is up' : 'quiz is not active' });
    const { questionId, selected, timeMs } = req.body ?? {};
    const ids = j(s.question_ids, []), ans = j(s.answers, {});
    if (!Number.isInteger(questionId) || !ids.includes(questionId)) return res.status(400).json({ error: 'question is not part of this quiz' });
    if (!Number.isInteger(selected) || selected < 0 || selected > 4) return res.status(400).json({ error: 'selected must be 0-4' });

    if (s.mode === 'exam') { // selection only; graded on Submit, and it can still be changed until then
      ans[questionId] = [selected, null];
      await q('UPDATE quiz_sessions SET answers = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(JSON.stringify(ans), s.id);
      return res.json({ pending: true, answered: Object.keys(ans).length });
    }
    if (questionId in ans) return res.status(409).json({ error: 'already answered' });
    const r = await q('SELECT answer, accepted, explanation, notes FROM questions WHERE id = ?').get(questionId);
    const accepted = j(r.accepted, []);
    const isCorrect = selected === r.answer || accepted.includes(selected);
    await tx(db, async () => {
      await q('INSERT INTO attempts (user_id, question_id, selected, is_correct, time_ms) VALUES (?,?,?,?,?)')
        .run(uid, questionId, selected, isCorrect ? 1 : 0, Number.isInteger(timeMs) ? timeMs : null);
      ans[questionId] = [selected, isCorrect];
      await q('UPDATE quiz_sessions SET answers = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(JSON.stringify(ans), s.id);
    });
    res.json({ isCorrect, answer: r.answer, accepted, explanation: r.explanation, notes: j(r.notes, []), answered: Object.keys(ans).length });
  });

  app.post('/api/quizzes/:id/finish', async (req, res) => {
    const uid = req.uid;
    let s = await load(uid, Number(req.params.id));
    if (!s) return res.status(404).json({ error: 'quiz not found' });
    if (s.status === 'active') s = await finalize(uid, s);
    res.json(result(s));
  });

  app.delete('/api/quizzes/:id', async (req, res) => {
    const uid = req.uid;
    await q(`UPDATE quiz_sessions SET status = 'discarded', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ? AND status = 'active'`).run(Number(req.params.id), uid);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------- notebook + heatmap
  app.get('/api/notebook', async (req, res) => {
    const uid = req.uid;
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 20));
    const offset = Math.max(0, parseInt(req.query.offset) || 0);
    const reason = ['wrong', 'skipped'].includes(String(req.query.reason)) ? String(req.query.reason) : '';
    const subject = req.query.subject ? String(req.query.subject) : '';
    const inner = `
      SELECT q.id, la.selected AS selected, la.created_at AS att_at, sk.skip_at,
        CASE WHEN la.id IS NOT NULL AND la.is_correct = 0 AND (sk.skip_at IS NULL OR la.created_at >= sk.skip_at) THEN 'wrong' ELSE 'skipped' END AS reason,
        MAX(COALESCE(la.created_at, ''), COALESCE(sk.skip_at, '')) AS at
      FROM questions q JOIN subjects s ON s.id = q.subject_id
      LEFT JOIN (${LATEST(uid)}) la ON la.question_id = q.id
      LEFT JOIN (SELECT question_id, MAX(created_at) AS skip_at FROM skips WHERE user_id = ${uid} GROUP BY question_id) sk ON sk.question_id = q.id
      WHERE q.id IN (${NOTEBOOK(uid)}) ${subject ? 'AND s.slug = ?' : ''}`;
    const p = subject ? [subject] : [];
    const W = reason ? 'WHERE reason = ?' : '';
    const pr = reason ? [reason] : [];
    const total = (await q(`SELECT COUNT(*) n FROM (${inner}) ${W}`).get(...p, ...pr)).n;
    const rows = await q(`SELECT * FROM (${inner}) ${W} ORDER BY at DESC LIMIT ? OFFSET ?`).all(...p, ...pr, limit, offset);
    const qs = new Map((await readQuestions(db, uid, rows.map((r) => r.id))).map((x) => [x.id, x]));
    res.json({
      total,
      items: rows.map((r) => ({ question: qs.get(r.id), reason: r.reason, yourAnswer: r.reason === 'wrong' ? r.selected : null, at: r.at })),
    });
  });

  app.get('/api/heatmap', async (req, res) => {
    const uid = req.uid;
    const rows = await q(`
      SELECT s.slug AS subject, s.name AS subjectName, s.position, t.id, t.name, t.group_name AS "group",
             COUNT(q.id) AS total, COUNT(l.id) AS attempted, COALESCE(SUM(l.is_correct), 0) AS correct, MAX(l.created_at) AS lastAt
      FROM topics t JOIN subjects s ON s.id = t.subject_id
      JOIN questions q ON q.topic_id = t.id
      LEFT JOIN (${LATEST(uid)}) l ON l.question_id = q.id
      GROUP BY t.id, s.slug, s.name, s.position ORDER BY s.position, attempted DESC, total DESC`).all();
    const now = Date.now();
    const subjects = new Map();
    for (const r of rows) {
      if (!subjects.has(r.subject)) subjects.set(r.subject, { slug: r.subject, name: r.subjectName, topics: [], unseen: 0 });
      const sub = subjects.get(r.subject);
      if (!r.attempted) { sub.unseen++; continue; }
      const acc = r.correct / r.attempted;
      const stale = r.lastAt ? (now - utc(r.lastAt)) / 864e5 > 21 : false;
      sub.topics.push({ id: r.id, name: r.name, total: r.total, attempted: r.attempted, correct: r.correct,
        accuracy: Math.round(acc * 100), bucket: r.attempted < 3 ? 'learning' : bucket(acc), stale, lastAt: r.lastAt });
    }
    res.json({ subjects: [...subjects.values()] });
  });
  return { start, result, load };
}
