import { LATEST, NOTEBOOK } from './sql.js';

const j = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const tzOf = (req) => {
  const n = parseInt(req.query.tz);
  return Number.isFinite(n) && n >= -720 && n <= 840 ? n : 0; // minutes east of UTC (IST = 330)
};
const iso = (d) => d.toISOString().slice(0, 10);


export const LEVELS = [
  [0, 'Aspirant'], [100, 'Prelims Starter'], [500, 'Practitioner'], [1500, 'Prelims Ready'], [3000, 'Topper Track'],
];

export const levelOf = (solved) => LEVELS.reduce((l, x) => (solved >= x[0] ? x : l), LEVELS[0])[1];

/** every active day (all time) in the user's timezone, with attempt counts */
export async function activeDays(db, uid, tz) {
  return await db.prepare(`SELECT date(created_at, ?) AS d, COUNT(*) AS c FROM attempts WHERE user_id = ? GROUP BY d ORDER BY d`)
    .all(`${tz >= 0 ? '+' : '-'}${Math.abs(tz)} minutes`, uid);
}

export function streaks(days, tz, now = Date.now()) {
  const set = new Set(days.map((x) => x.d));
  let max = 0, run = 0, prev = null;
  for (const { d } of days) {
    run = prev && (Date.parse(d) - Date.parse(prev)) / 864e5 === 1 ? run + 1 : 1;
    max = Math.max(max, run); prev = d;
  }
  const today = new Date(now + tz * 60000);
  let cur = 0;
  let cursor = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  if (!set.has(iso(cursor))) cursor = new Date(cursor.getTime() - 864e5); // today not practised yet: streak is still alive
  while (set.has(iso(cursor))) { cur++; cursor = new Date(cursor.getTime() - 864e5); }
  return { max, current: cur };
}

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const handle = (v, max) => clean(v, 200).replace(/^https?:\/\/(www\.)?(github\.com|linkedin\.com\/in)\//i, '').replace(/\/+$/, '').slice(0, max);

export const RESERVED = new Set(['admin', 'administrator', 'moderator', 'mod', 'support', 'questionhour', 'prashnasetu', 'system', 'deleted', 'me', 'null', 'undefined']);

export function mountProfile(app, db) {
  const row = async (uid) => await db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
  const shape = (u) => ({
    name: u.name, username: u.username ?? '', bio: u.bio, avatarUrl: u.avatar_url, location: u.location,
    organization: u.organization, github: u.github, linkedin: u.linkedin, targetExam: u.target_exam, targetDate: u.target_date,
    tags: j(u.tags, []), memberSince: u.created_at,
  });

  app.get('/api/profile', async (req, res) => res.json(shape(await row(req.uid))));

  /** is this username free for me? Same rules as saving the profile; case does not matter */
  app.get('/api/profile/username', async (req, res) => {
    const username = clean(req.query.u, 40).replace(/^@/, '');
    if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) return res.json({ available: false, message: 'Use 3-30 letters, digits or underscores.' });
    if (RESERVED.has(username.toLowerCase())) return res.json({ available: false, message: 'That username is reserved.' });
    const taken = await db.prepare('SELECT id FROM users WHERE lower(username) = lower(?) AND id <> ?').get(username, req.uid);
    res.json(taken ? { available: false, message: `@${username} is taken.` } : { available: true, message: `@${username} is available.` });
  });

  app.put('/api/profile', async (req, res) => {
    const uid = req.uid;
    const b = req.body ?? {};
    const errors = [];
    const name = clean(b.name, 60);
    if (!name) errors.push('name is required');
    const username = clean(b.username, 30);
    if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) errors.push('username must be 3-30 letters, digits or underscores');
    else if (RESERVED.has(username.toLowerCase()) && username.toLowerCase() !== String((await row(uid)).username ?? '').toLowerCase()) errors.push('that username is reserved');
    const avatar = clean(b.avatarUrl, 500);
    // an image URL, or a built-in avatar code drawn by the web app (avatar:b2s1h3...)
    if (avatar && !/^https?:\/\//i.test(avatar) && !/^avatar:([a-z]\d{1,2}){1,12}$/.test(avatar)) errors.push('avatarUrl must start with http:// or https://, or be a built-in avatar');
    const tags = Array.isArray(b.tags) ? [...new Set(b.tags.map((t) => clean(t, 24)).filter(Boolean))].slice(0, 10) : [];
    const targetDate = clean(b.targetDate, 10);
    if (targetDate && !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) errors.push('targetDate must be YYYY-MM-DD');
    if (errors.length) return res.status(400).json({ error: errors.join('; ') });
    try {
      await db.prepare(`UPDATE users SET name=?, username=?, bio=?, avatar_url=?, location=?, organization=?, github=?, linkedin=?, target_exam=?, target_date=?, tags=? WHERE id=?`)
        .run(name, username, clean(b.bio, 280), avatar, clean(b.location, 60), clean(b.organization, 80),
          handle(b.github, 60), handle(b.linkedin, 80), clean(b.targetExam, 60), targetDate, JSON.stringify(tags), uid);
    } catch (e) {
      if (/UNIQUE/i.test(String(e.message))) return res.status(409).json({ error: 'That username is taken' });
      throw e;
    }
    res.json(shape(await row(uid)));
  });

  app.get('/api/profile/activity', async (req, res) => {
    const uid = req.uid;
    const tz = tzOf(req);
    const all = await activeDays(db, uid, tz);
    const now = new Date(Date.now() + tz * 60000);
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const from = iso(new Date(today - 364 * 864e5));
    const days = all.filter((x) => x.d >= from).map((x) => ({ date: x.d, count: x.c }));
    const s = streaks(all, tz);
    res.json({
      from, to: iso(new Date(today)), days,
      total: days.reduce((a, x) => a + x.count, 0), activeDays: days.length,
      maxStreak: s.max, currentStreak: s.current,
    });
  });

  app.get('/api/profile/summary', async (req, res) => {
    const uid = req.uid;
    const tz = tzOf(req);
    const totals = await db.prepare(`SELECT COUNT(DISTINCT question_id) AS attempted,
        COUNT(DISTINCT CASE WHEN is_correct = 1 THEN question_id END) AS solved,
        COUNT(*) AS attempts, COALESCE(SUM(time_ms), 0) AS time_ms
      FROM attempts WHERE user_id = ?`).get(uid);
    const totalQuestions = (await db.prepare('SELECT COUNT(*) n FROM questions').get()).n;
    const bySubject = await db.prepare(`
      SELECT s.slug, s.name, COUNT(DISTINCT q.id) AS total,
             COUNT(DISTINCT CASE WHEN a.is_correct = 1 THEN a.question_id END) AS solved,
             COUNT(DISTINCT a.question_id) AS attempted
      FROM subjects s JOIN questions q ON q.subject_id = s.id
      LEFT JOIN attempts a ON a.question_id = q.id AND a.user_id = ${uid}
      GROUP BY s.id ORDER BY s.position`).all();
    const latestBySubject = await db.prepare(`
      SELECT s.slug, s.name, COUNT(*) AS attempted, SUM(l.is_correct) AS correct
      FROM (${LATEST(uid)}) l JOIN questions q ON q.id = l.question_id JOIN subjects s ON s.id = q.subject_id GROUP BY s.id`).all();
    const topicRows = await db.prepare(`
      SELECT t.id, t.name, s.slug AS subject, COUNT(*) AS attempted, SUM(l.is_correct) AS correct
      FROM (${LATEST(uid)}) l JOIN questions q ON q.id = l.question_id
      JOIN topics t ON t.id = q.topic_id JOIN subjects s ON s.id = q.subject_id
      GROUP BY t.id, s.slug HAVING COUNT(*) >= 3`).all();
    const skills = { strong: [], developing: [], weak: [] };
    for (const t of topicRows) {
      const acc = t.correct / t.attempted;
      const bucket = acc >= 0.75 && t.attempted >= 5 ? 'strong' : acc < 0.5 ? 'weak' : 'developing';
      skills[bucket].push({ topicId: t.id, name: t.name, subject: t.subject, solved: t.correct, attempted: t.attempted, accuracy: Math.round(acc * 100) });
    }
    skills.strong.sort((a, b) => b.solved - a.solved);
    skills.developing.sort((a, b) => b.solved - a.solved);
    skills.weak.sort((a, b) => a.accuracy - b.accuracy || b.attempted - a.attempted);

    const counts = await db.prepare(`SELECT
        (SELECT COUNT(*) FROM notes WHERE user_id = ${uid}) AS notes,
        (SELECT COUNT(*) FROM bookmarks WHERE user_id = ${uid}) AS bookmarks,
        (SELECT COUNT(*) FROM (${NOTEBOOK(uid)})) AS toRevise`).get();

    const st = streaks(await activeDays(db, uid, tz), tz);
    const accuracy = totals.attempted ? Math.round((100 * latestBySubject.reduce((a, x) => a + x.correct, 0)) /
      latestBySubject.reduce((a, x) => a + x.attempted, 0)) : null;

    const defs = [
      ['first-step', 'First Step', 'Answer your first question', totals.attempted >= 1],
      ['streak-7', '7-Day Streak', 'Practise 7 days in a row', st.max >= 7],
      ['century', 'Century', 'Solve 100 questions', totals.solved >= 100],
      ['note-taker', 'Note Taker', 'Write 25 revision notes', counts.notes >= 25],
      ['streak-30', '30-Day Streak', 'Practise 30 days in a row', st.max >= 30],
      ['five-hundred', '500 Club', 'Solve 500 questions', totals.solved >= 500],
      ['thousand', 'Prelims Marathon', 'Solve 1,000 questions', totals.solved >= 1000],
      ...latestBySubject.filter((x) => x.attempted >= 50 && x.correct / x.attempted >= 0.75)
        .map((x) => [`pro-${x.slug}`, `${x.name} Pro`, `75%+ accuracy over 50+ ${x.name} questions`, true]),
    ].map(([id, name, description, earned]) => ({ id, name, description, earned }));

    let level = LEVELS[0], next = null;
    for (let i = 0; i < LEVELS.length; i++) if (totals.solved >= LEVELS[i][0]) { level = LEVELS[i]; next = LEVELS[i + 1] ?? null; }

    res.json({
      totalQuestions, solved: totals.solved, attempting: totals.attempted - totals.solved,
      attempts: totals.attempts, accuracy, timeMinutes: Math.round(totals.time_ms / 60000),
      level: { name: level[1], next: next ? { name: next[1], at: next[0] } : null },
      bySubject, skills, counts, streak: { current: st.current, max: st.max }, badges: defs,
    });
  });

  app.get('/api/profile/recent', async (req, res) => {
    const uid = req.uid;
    const tab = String(req.query.tab ?? 'attempts');
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 20));
    const head = `q.id AS questionId, substr(q.stem, 1, 160) AS stem, s.slug AS subject, s.name AS subjectName`;
    const join = `JOIN questions q ON q.id = X.question_id JOIN subjects s ON s.id = q.subject_id`;
    let rows;
    if (tab === 'attempts') {
      rows = await db.prepare(`SELECT ${head}, X.is_correct AS isCorrect, X.created_at AS at FROM attempts X ${join}
        WHERE X.user_id = ? ORDER BY X.id DESC LIMIT ?`).all(uid, limit);
    } else if (tab === 'wrong') {
      rows = await db.prepare(`SELECT ${head}, X.is_correct AS isCorrect, X.created_at AS at FROM (${LATEST(uid)}) X ${join}
        WHERE X.is_correct = 0 ORDER BY X.id DESC LIMIT ?`).all(limit);
    } else if (tab === 'bookmarks') {
      rows = await db.prepare(`SELECT ${head}, X.created_at AS at FROM bookmarks X ${join} WHERE X.user_id = ? ORDER BY X.created_at DESC LIMIT ?`).all(uid, limit);
    } else if (tab === 'notes') {
      rows = await db.prepare(`SELECT ${head}, X.body AS note, X.updated_at AS at FROM notes X ${join} WHERE X.user_id = ? ORDER BY X.updated_at DESC LIMIT ?`).all(uid, limit);
    } else return res.status(400).json({ error: 'tab must be attempts, wrong, bookmarks or notes' });
    res.json(rows.map((r) => ({ ...r, isCorrect: r.isCorrect == null ? undefined : !!r.isCorrect })));
  });
}
