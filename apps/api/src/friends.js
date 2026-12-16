import { GRADABLE } from './sql.js';
import { streaks, levelOf } from './profile.js';

/**
 * Friends: anyone can follow anyone (no approval) and practice stats are visible to everyone signed in.
 * "Your circle" is you plus the people you follow. Challenges send the same questions to several people;
 * each plays them as a timed exam and the scores are compared.
 */
const j = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const tzOf = (req) => { const n = parseInt(req.query.tz); return Number.isFinite(n) && n >= -720 && n <= 840 ? n : 0; };
const PERIODS = { week: 7, month: 30, all: 0 };
const MAX_CIRCLE = 200;

export function mountFriends(app, db, quiz) {
  const q = (sql) => db.prepare(sql);
  const marks = (ids) => ids.map(() => '?').join(',');
  const person = (u) => ({ id: Number(u.id), username: u.username || u.name, name: u.name, avatarUrl: u.avatar_url || '' });
  const byName = async (name) => await q('SELECT id, username, name, avatar_url FROM users WHERE lower(username) = lower(?)')
    .get(String(name ?? '').trim().replace(/^@/, '').slice(0, 30));
  const following = async (uid) => (await q('SELECT followee_id AS id FROM follows WHERE follower_id = ?').all(uid)).map((r) => Number(r.id));

  /** practice numbers for several people at once: `answered`/`correct` within the period, the rest all-time */
  async function stats(uids, tz, days) {
    const out = new Map(uids.map((id) => [id, { answered: 0, correct: 0, accuracy: null, solved: 0, streak: 0, bestStreak: 0, activeDays: 0, level: levelOf(0) }]));
    if (!uids.length) return out;
    const p = days ? [new Date(Date.now() - days * 864e5).toISOString().replace('T', ' ').slice(0, 19)] : [];
    const [period, solved, daysRows] = await Promise.all([
      q(`SELECT user_id, COUNT(*) AS n, SUM(is_correct) AS c FROM attempts WHERE user_id IN (${marks(uids)})
         ${days ? 'AND created_at >= ?' : ''} GROUP BY user_id`).all(...uids, ...p),
      q(`SELECT user_id, COUNT(DISTINCT question_id) AS n FROM attempts WHERE user_id IN (${marks(uids)}) AND is_correct = 1 GROUP BY user_id`).all(...uids),
      q(`SELECT user_id, date(created_at, ?) AS d, COUNT(*) AS c FROM attempts WHERE user_id IN (${marks(uids)})
         GROUP BY user_id, d ORDER BY user_id, d`).all(`${tz >= 0 ? '+' : '-'}${Math.abs(tz)} minutes`, ...uids),
    ]);
    for (const r of period) {
      const s = out.get(Number(r.user_id));
      s.answered = Number(r.n); s.correct = Number(r.c ?? 0);
      s.accuracy = s.answered ? Math.round((100 * s.correct) / s.answered) : null;
    }
    for (const r of solved) { const s = out.get(Number(r.user_id)); s.solved = Number(r.n); s.level = levelOf(s.solved); }
    const per = new Map();
    for (const r of daysRows) { const k = Number(r.user_id); if (!per.has(k)) per.set(k, []); per.get(k).push({ d: r.d, c: Number(r.c) }); }
    for (const [k, list] of per) {
      const st = streaks(list, tz), s = out.get(k);
      s.streak = st.current; s.bestStreak = st.max;
      if (days) { const from = new Date(Date.now() + tz * 60000 - (days - 1) * 864e5).toISOString().slice(0, 10); s.activeDays = list.filter((x) => x.d >= from).length; }
      else s.activeDays = list.length;
    }
    return out;
  }

  // ---------------------------------------------------------------- follows
  app.put('/api/follows/:username', async (req, res) => {
    const u = await byName(req.params.username);
    if (!u) return res.status(404).json({ error: 'not found', message: 'No one has that username.' });
    if (Number(u.id) === req.uid) return res.status(400).json({ error: 'self', message: 'You cannot follow yourself.' });
    const n = (await q('SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?').get(req.uid)).n;
    if (Number(n) >= MAX_CIRCLE) return res.status(400).json({ error: 'limit', message: `You can follow up to ${MAX_CIRCLE} people.` });
    await q('INSERT OR IGNORE INTO follows (follower_id, followee_id) VALUES (?,?)').run(req.uid, u.id);
    res.json({ following: true });
  });

  app.delete('/api/follows/:username', async (req, res) => {
    const u = await byName(req.params.username);
    if (u) await q('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?').run(req.uid, u.id);
    res.json({ following: false });
  });

  /** people you follow and people who follow you */
  app.get('/api/friends', async (req, res) => {
    const [out, inn] = await Promise.all([
      q(`SELECT u.id, u.username, u.name, u.avatar_url FROM follows f JOIN users u ON u.id = f.followee_id
         WHERE f.follower_id = ? ORDER BY f.created_at DESC`).all(req.uid),
      q(`SELECT u.id, u.username, u.name, u.avatar_url FROM follows f JOIN users u ON u.id = f.follower_id
         WHERE f.followee_id = ? ORDER BY f.created_at DESC`).all(req.uid),
    ]);
    const mine = new Set(out.map((u) => Number(u.id)));
    const back = new Set(inn.map((u) => Number(u.id)));
    res.json({
      following: out.map((u) => ({ ...person(u), followsYou: back.has(Number(u.id)) })),
      followers: inn.map((u) => ({ ...person(u), following: mine.has(Number(u.id)) })),
    });
  });

  app.get('/api/friends/search', async (req, res) => {
    const term = String(req.query.q ?? '').trim().replace(/^@/, '').toLowerCase().slice(0, 40);
    if (term.length < 2) return res.json([]);
    const like = `%${term.replace(/[%_\\]/g, '')}%`;
    const rows = await q(`SELECT u.id, u.username, u.name, u.avatar_url,
        EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followee_id = u.id) AS following
      FROM users u WHERE u.id <> ? AND u.username IS NOT NULL AND u.username <> ''
        AND (lower(u.username) LIKE ? OR lower(u.name) LIKE ?)
      ORDER BY CASE WHEN lower(u.username) = ? THEN 0 WHEN lower(u.username) LIKE ? THEN 1 ELSE 2 END, u.username LIMIT 10`)
      .all(req.uid, req.uid, like, like, term, `${term}%`);
    res.json(rows.map((u) => ({ ...person(u), following: !!Number(u.following) })));
  });

  /** you and everyone you follow, with numbers for the chosen period; the client sorts by the metric shown */
  app.get('/api/friends/leaderboard', async (req, res) => {
    const period = String(req.query.period ?? 'week');
    const days = PERIODS[period] ?? 7;
    const ids = [req.uid, ...(await following(req.uid))];
    const [users, st] = await Promise.all([
      q(`SELECT id, username, name, avatar_url FROM users WHERE id IN (${marks(ids)})`).all(...ids),
      stats(ids, tzOf(req), days),
    ]);
    const rows = users.map((u) => ({ ...person(u), me: Number(u.id) === req.uid, ...st.get(Number(u.id)) }));
    rows.sort((a, b) => b.correct - a.correct || b.answered - a.answered || b.streak - a.streak || a.username.localeCompare(b.username));
    res.json({ period: PERIODS[period] === undefined ? 'week' : period, rows });
  });

  /** someone's practice stats, side by side with yours, and the follow links between you */
  app.get('/api/users/:username/compare', async (req, res) => {
    const u = await byName(req.params.username);
    if (!u) return res.status(404).json({ error: 'not found', message: 'No one has that username.' });
    const them = Number(u.id), me = req.uid, ids = them === me ? [me] : [me, them];
    const period = PERIODS[String(req.query.period)] === undefined ? 'all' : String(req.query.period);
    const [st, subjects, rows, links, counts] = await Promise.all([
      stats(ids, tzOf(req), PERIODS[period]),
      q('SELECT id, slug, name FROM subjects ORDER BY position').all(),
      q(`SELECT q.subject_id AS sid, a.user_id, COUNT(DISTINCT a.question_id) AS attempted,
           COUNT(DISTINCT CASE WHEN a.is_correct = 1 THEN a.question_id END) AS solved
         FROM attempts a JOIN questions q ON q.id = a.question_id WHERE a.user_id IN (${marks(ids)})
         GROUP BY q.subject_id, a.user_id`).all(...ids),
      q(`SELECT follower_id, followee_id FROM follows WHERE (follower_id = ? AND followee_id = ?) OR (follower_id = ? AND followee_id = ?)`).all(me, them, them, me),
      q(`SELECT (SELECT COUNT(*) FROM follows WHERE followee_id = ?) AS followers, (SELECT COUNT(*) FROM follows WHERE follower_id = ?) AS following`).get(them, them),
    ]);
    const cell = (sid, uid) => {
      const r = rows.find((x) => Number(x.sid) === Number(sid) && Number(x.user_id) === uid);
      const attempted = Number(r?.attempted ?? 0), solved = Number(r?.solved ?? 0);
      return { attempted, solved, accuracy: attempted ? Math.round((100 * solved) / attempted) : null };
    };
    res.json({
      user: person(u), self: them === me, period,
      following: links.some((l) => Number(l.follower_id) === me && Number(l.followee_id) === them),
      followsYou: links.some((l) => Number(l.follower_id) === them && Number(l.followee_id) === me),
      followers: Number(counts.followers), followingCount: Number(counts.following),
      them: st.get(them), me: them === me ? null : st.get(me),
      subjects: subjects.map((s) => ({ slug: s.slug, name: s.name, them: cell(s.id, them), me: them === me ? null : cell(s.id, me) }))
        .filter((s) => s.them.attempted || s.me?.attempted),
    });
  });

  // ---------------------------------------------------------------- challenges
  const getChallenge = async (id) => await q('SELECT * FROM challenges WHERE id = ?').get(id);
  /** the sender and the invitees, with how far each got; others' scores stay hidden until you have finished */
  async function shape(c, uid) {
    const ids = j(c.question_ids, []);
    const [invites, sessions, sender] = await Promise.all([
      q(`SELECT i.user_id, i.status, u.id, u.username, u.name, u.avatar_url FROM challenge_invites i JOIN users u ON u.id = i.user_id
         WHERE i.challenge_id = ? ORDER BY i.created_at, i.user_id`).all(c.id),
      q(`SELECT * FROM quiz_sessions WHERE challenge_id = ? AND status <> 'discarded' ORDER BY id`).all(c.id),
      q('SELECT id, username, name, avatar_url FROM users WHERE id = ?').get(c.user_id),
    ]);
    const people = [{ u: sender, invite: 'sender' }, ...invites.map((i) => ({ u: i, invite: i.status }))];
    const mine = sessions.find((s) => Number(s.user_id) === uid);
    const iFinished = mine?.status === 'finished';
    const players = people.map(({ u, invite }) => {
      const s = sessions.find((x) => Number(x.user_id) === Number(u.id));
      const status = s?.status === 'finished' ? 'finished' : s ? 'playing' : invite === 'declined' ? 'declined' : 'waiting';
      const out = { user: person(u), me: Number(u.id) === uid, sender: invite === 'sender', status };
      if (status === 'finished') {
        const r = quiz.result(s);
        out.finishedAt = s.finished_at;
        if (iFinished || Number(u.id) === uid) Object.assign(out, { correct: r.correct, wrong: r.wrong, marks: r.marks, timeSec: r.timeUsedSec ?? null });
      }
      return out;
    });
    // ranking among those who finished: marks, then less time
    const done = players.filter((p) => p.marks !== undefined).sort((a, b) => b.marks - a.marks || (a.timeSec ?? 1e9) - (b.timeSec ?? 1e9));
    done.forEach((p, i) => { p.rank = i + 1; });
    const myInvite = invites.find((i) => Number(i.user_id) === uid);
    return {
      id: Number(c.id), title: c.title, total: ids.length, negative: !!c.negative, createdAt: c.created_at,
      from: person(sender), mine: Number(c.user_id) === uid,
      myStatus: players.find((p) => p.me)?.status ?? 'waiting', myQuizId: mine ? Number(mine.id) : null,
      declined: myInvite?.status === 'declined', revealed: iFinished, players,
    };
  }
  const canSee = async (c, uid) => Number(c.user_id) === uid ||
    !!(await q('SELECT 1 AS x FROM challenge_invites WHERE challenge_id = ? AND user_id = ?').get(c.id, uid));

  app.post('/api/challenges', async (req, res) => {
    const b = req.body ?? {};
    const names = [...new Set((Array.isArray(b.to) ? b.to : [b.to]).filter((x) => typeof x === 'string' && x.trim()))].slice(0, 20);
    if (!names.length) return res.status(400).json({ error: 'no one', message: 'Pick at least one person to challenge.' });
    const users = [];
    for (const n of names) {
      const u = await byName(n);
      if (!u) return res.status(404).json({ error: 'not found', message: `No one is called @${String(n).replace(/^@/, '')}.` });
      if (Number(u.id) !== req.uid) users.push(u);
    }
    if (!users.length) return res.status(400).json({ error: 'no one', message: 'Pick someone other than yourself.' });
    const recent = (await q(`SELECT COUNT(*) AS n FROM challenges WHERE user_id = ? AND created_at >= ?`)
      .get(req.uid, new Date(Date.now() - 864e5).toISOString().replace('T', ' ').slice(0, 19))).n;
    if (Number(recent) >= 30) return res.status(429).json({ error: 'slow down', message: 'That is a lot of challenges for one day. Try again tomorrow.' });

    let ids, title, negative = b.negative === true;
    if (b.quizId) { // the questions of a quiz you have finished
      const s = await quiz.load(req.uid, Number(b.quizId));
      if (!s || s.status !== 'finished') return res.status(400).json({ error: 'quiz', message: 'Finish the quiz first, then challenge someone with it.' });
      ids = j(s.question_ids, []); title = s.title.replace(/^(Quiz|Exam|Smart Quiz|Smart Exam)\s·\s/, ''); negative = !!s.negative;
    } else {
      const size = Math.min(50, Math.max(5, parseInt(b.size) || 10));
      const subjects = (Array.isArray(b.subjects) ? b.subjects : []).map(String).slice(0, 20);
      ids = (await q(`SELECT q.id FROM questions q JOIN subjects s ON s.id = q.subject_id WHERE ${GRADABLE}
        ${subjects.length ? `AND s.slug IN (${marks(subjects)})` : ''} ORDER BY RANDOM() LIMIT ?`).all(...subjects, size)).map((r) => Number(r.id));
      if (!ids.length) return res.status(400).json({ error: 'no questions', message: 'No questions match these subjects.' });
      if (subjects.length === 1) title = (await q('SELECT name FROM subjects WHERE slug = ?').get(subjects[0]))?.name ?? subjects[0];
      else title = subjects.length ? `${subjects.length} subjects` : 'All subjects';
    }
    title = `${ids.length} questions · ${title}`.slice(0, 120);
    const id = Number((await q('INSERT INTO challenges (user_id, title, question_ids, negative) VALUES (?,?,?,?)')
      .run(req.uid, title, JSON.stringify(ids), negative ? 1 : 0)).lastInsertRowid);
    for (const u of users) await q('INSERT OR IGNORE INTO challenge_invites (challenge_id, user_id) VALUES (?,?)').run(id, u.id);
    // a challenge made from your finished quiz already has your score
    if (b.quizId) await q('UPDATE quiz_sessions SET challenge_id = ? WHERE id = ? AND user_id = ? AND challenge_id IS NULL').run(id, Number(b.quizId), req.uid);
    res.status(201).json(await shape(await getChallenge(id), req.uid));
  });

  /** challenges you sent or were sent, newest first, plus how many are waiting for you */
  app.get('/api/challenges', async (req, res) => {
    const rows = await q(`SELECT c.* FROM challenges c WHERE c.user_id = ?
        OR c.id IN (SELECT challenge_id FROM challenge_invites WHERE user_id = ?) ORDER BY c.id DESC LIMIT 30`).all(req.uid, req.uid);
    const list = await Promise.all(rows.map((c) => shape(c, req.uid)));
    res.json({ waiting: list.filter((c) => c.myStatus === 'waiting' && !c.declined).length, challenges: list });
  });

  app.get('/api/challenges/:id', async (req, res) => {
    const c = await getChallenge(Number(req.params.id));
    if (!c || !(await canSee(c, req.uid))) return res.status(404).json({ error: 'not found', message: 'This challenge does not exist.' });
    res.json(await shape(c, req.uid));
  });

  /** start (or go back to) your attempt: a timed exam over the challenge's questions */
  app.post('/api/challenges/:id/play', async (req, res) => {
    const c = await getChallenge(Number(req.params.id));
    if (!c || !(await canSee(c, req.uid))) return res.status(404).json({ error: 'not found', message: 'This challenge does not exist.' });
    const ids = j(c.question_ids, []);
    const s = await q(`SELECT id, status FROM quiz_sessions WHERE challenge_id = ? AND user_id = ? AND status <> 'discarded' ORDER BY id DESC`).get(c.id, req.uid);
    if (s) return res.json({ id: Number(s.id), total: ids.length, status: s.status });
    await q(`UPDATE challenge_invites SET status = 'open' WHERE challenge_id = ? AND user_id = ?`).run(c.id, req.uid);
    await quiz.start({ uid: req.uid, kind: 'challenge', mode: 'exam', negative: !!c.negative, title: `Challenge · ${c.title}`,
      ids, replace: req.body?.replace === true, challengeId: c.id }, res);
  });

  app.post('/api/challenges/:id/decline', async (req, res) => {
    await q(`UPDATE challenge_invites SET status = 'declined' WHERE challenge_id = ? AND user_id = ?`).run(Number(req.params.id), req.uid);
    res.json({ ok: true });
  });
}

