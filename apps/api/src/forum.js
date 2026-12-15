import { tx } from './db.js';

/** general categories people post in; 'question' holds one discussion thread per question */
export const CATEGORIES = [
  ['strategy', 'Strategy'], ['resources', 'Resources'], ['current', 'Current Affairs'],
  ['doubts', 'Doubts'], ['feedback', 'Feedback'], ['question', 'Question discussions'],
];
const POSTABLE = new Set(CATEGORIES.map(([c]) => c).filter((c) => c !== 'question'));
const MAX = { title: 150, body: 5000, reason: 300, comment: 500 };
/** the emoji people can react to a post with */
export const REACTIONS = ['👍', '❤️', '😂', '😮', '🙏', '🔥'];
const MAX_TAGS = 5;
const RATE = { posts: 10, threads: 3, minutes: 10 };      // per user, moderators are exempt
const PAGE = 30;

/** FORUM_ADMINS: comma-separated emails; such an account is admin once its email is verified */
export const adminList = (s) => String(s || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
export function roleOf(u, admins = []) {
  if (!u) return 'user';
  if (u.email && u.email_verified && admins.includes(String(u.email).toLowerCase())) return 'admin';
  return u.role === 'admin' || u.role === 'moderator' ? u.role : 'user';
}

const clean = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '');
const idOf = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
/** '#Polity, art 280' -> ['polity', 'art', '280']: lowercase letters, digits and dashes, 2-24 long, at most 5 */
export function parseTags(v) {
  const raw = Array.isArray(v) ? v.join(' ') : typeof v === 'string' ? v : '';
  const out = [];
  for (const w of raw.toLowerCase().split(/[\s,]+/)) {
    const t = w.replace(/^#+/, '').replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '').slice(0, 24);
    if (t.length >= 2 && !out.includes(t)) out.push(t);
    if (out.length === MAX_TAGS) break;
  }
  return out;
}
const tagCol = (tags) => (tags.length ? `,${tags.join(',')},` : '');
const sqlTime = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);   // stored timestamps are UTC 'YYYY-MM-DD HH:MM:SS'

const AUTHOR = 'u.username AS a_username, u.name AS a_name, u.avatar_url AS a_avatar, u.role AS a_role, u.email AS a_email, u.email_verified AS a_ev';

export function mountForum(app, db, { admins = [] } = {}) {
  const q = (sql) => db.prepare(sql);
  const author = (r) => ({
    id: r.user_id, username: r.a_username || r.a_name, name: r.a_name, avatarUrl: r.a_avatar || '',
    role: roleOf({ role: r.a_role, email: r.a_email, email_verified: r.a_ev }, admins),
  });
  async function viewer(req) {
    const u = await q('SELECT id, role, email, email_verified FROM users WHERE id = ?').get(req.uid);
    const role = roleOf(u, admins);
    return { uid: req.uid, role, mod: role !== 'user', admin: role === 'admin' };
  }
  const shapePost = (r, v) => {
    const gone = r.deleted ? 'deleted' : r.hidden && !v.mod ? 'hidden' : null;
    return {
      id: r.id, threadId: r.thread_id, kind: r.kind, score: r.score, voted: !!r.voted,
      hidden: !!r.hidden, deleted: !!r.deleted, resolved: !!r.resolved_at,
      body: gone ? '' : r.body, mine: r.user_id === v.uid,
      author: gone === 'deleted' ? null : author(r), createdAt: r.created_at, editedAt: r.edited_at,
    };
  };
  const shapeThread = (r) => ({
    id: r.id, category: r.category, title: r.title, questionId: r.question_id,
    pinned: !!r.pinned, locked: !!r.locked, hidden: !!r.hidden,
    postCount: r.post_count, score: r.score, lastPostAt: r.last_post_at, createdAt: r.created_at,
    author: author(r), excerpt: r.excerpt ?? undefined,
    tags: String(r.tags ?? '').split(',').filter(Boolean),
  });

  const getThread = (id) => q(`SELECT t.*, ${AUTHOR} FROM forum_threads t JOIN users u ON u.id = t.user_id WHERE t.id = ?`).get(id);
  const getPosts = (threadId, uid, byScore) => q(`SELECT p.*, ${AUTHOR}, v.user_id AS voted FROM forum_posts p
      JOIN users u ON u.id = p.user_id LEFT JOIN forum_votes v ON v.post_id = p.id AND v.user_id = ?
      WHERE p.thread_id = ? ORDER BY ${byScore ? 'p.deleted, p.hidden, p.score DESC, p.id' : 'p.id'}`).all(uid, threadId);
  /** posts with their emoji reactions and comments */
  async function withExtras(rows, v) {
    const posts = rows.map((r) => shapePost(r, v));
    const ids = posts.filter((p) => p.author && p.body).map((p) => p.id);
    if (!ids.length) return posts.map((p) => ({ ...p, reactions: [], comments: [] }));
    const IN = `(${ids.map(() => '?').join(',')})`;
    const [rx, cm] = await Promise.all([
      q(`SELECT post_id, emoji, COUNT(*) AS n, MAX(CASE WHEN user_id = ? THEN 1 ELSE 0 END) AS mine
        FROM forum_reactions WHERE post_id IN ${IN} GROUP BY post_id, emoji`).all(v.uid, ...ids),
      q(`SELECT c.id, c.post_id, c.body, c.created_at, c.user_id, ${AUTHOR} FROM forum_comments c JOIN users u ON u.id = c.user_id
        WHERE c.post_id IN ${IN} AND c.deleted = 0 ORDER BY c.id`).all(...ids),
    ]);
    return posts.map((p) => ({
      ...p,
      reactions: REACTIONS.map((emoji) => rx.find((r) => r.post_id === p.id && r.emoji === emoji))
        .filter(Boolean).map((r) => ({ emoji: r.emoji, count: Number(r.n), mine: !!Number(r.mine) })),
      comments: cm.filter((c) => c.post_id === p.id)
        .map((c) => ({ id: c.id, postId: c.post_id, body: c.body, author: author(c), createdAt: c.created_at, mine: c.user_id === v.uid })),
    }));
  }
  const getPost = (id) => q('SELECT p.*, t.locked, t.hidden AS t_hidden, t.question_id FROM forum_posts p JOIN forum_threads t ON t.id = p.thread_id WHERE p.id = ?').get(id);

  /** null when the user may post now, otherwise a message */
  async function slowDown(v, newThread) {
    if (v.mod) return null;
    const since = sqlTime(Date.now() - RATE.minutes * 60e3);
    const [p, t] = await Promise.all([
      q('SELECT COUNT(*) n FROM forum_posts WHERE user_id = ? AND created_at >= ?').get(v.uid, since),
      newThread ? q('SELECT COUNT(*) n FROM forum_threads WHERE user_id = ? AND created_at >= ?').get(v.uid, since) : { n: 0 },
    ]);
    if (p.n >= RATE.posts) return `You can post ${RATE.posts} times every ${RATE.minutes} minutes. Please wait a little.`;
    if (t.n >= RATE.threads) return `You can start ${RATE.threads} threads every ${RATE.minutes} minutes. Please wait a little.`;
    return null;
  }
  const bad = (res, status, error, message) => res.status(status).json({ error, message: message ?? error });

  /** adds a post to a thread and bumps it */
  async function addPost(threadId, uid, body, kind = 'post') {
    return await tx(db, async () => {
      const id = Number((await q('INSERT INTO forum_posts (thread_id, user_id, body, kind) VALUES (?,?,?,?)').run(threadId, uid, body, kind)).lastInsertRowid);
      await q('UPDATE forum_threads SET post_count = post_count + 1, last_post_at = CURRENT_TIMESTAMP WHERE id = ?').run(threadId);
      return id;
    });
  }

  // ---------------------------------------------------------------- browsing
  app.get('/api/forum/categories', async (req, res) => {
    const v = await viewer(req);
    const rows = await q(`SELECT category, COUNT(*) AS n FROM forum_threads ${v.mod ? '' : 'WHERE hidden = 0'} GROUP BY category`).all();
    const n = new Map(rows.map((r) => [r.category, r.n]));
    res.json(CATEGORIES.map(([slug, name]) => ({ slug, name, count: n.get(slug) ?? 0 })));
  });

  app.get('/api/forum/tags', async (req, res) => {
    const v = await viewer(req);
    const rows = await q(`SELECT tags FROM forum_threads WHERE tags <> '' ${v.mod ? '' : 'AND hidden = 0'} ORDER BY id DESC LIMIT 1000`).all();
    const n = new Map();
    for (const r of rows) for (const t of String(r.tags).split(',').filter(Boolean)) n.set(t, (n.get(t) ?? 0) + 1);
    res.json([...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 20).map(([tag, count]) => ({ tag, count })));
  });

  app.get('/api/forum/threads', async (req, res) => {
    const v = await viewer(req);
    const where = [], p = [];
    if (!v.mod) where.push('t.hidden = 0');
    const cat = String(req.query.category ?? '');
    if (cat) {
      if (!CATEGORIES.some(([c]) => c === cat)) return bad(res, 400, 'bad category');
      where.push('t.category = ?'); p.push(cat);
    }
    const search = clean(req.query.q, 100);
    if (search) { const s = `%${search.replace(/[%_]/g, '')}%`; where.push('(t.title LIKE ? OR t.tags LIKE ?)'); p.push(s, s); }
    const tag = parseTags(String(req.query.tag ?? ''))[0];
    if (tag) { where.push('t.tags LIKE ?'); p.push(`%,${tag},%`); }
    const by = clean(req.query.user, 30).replace(/^@/, '');
    if (by) { where.push('lower(u.username) = lower(?)'); p.push(by); }
    const order = { top: 't.score DESC, t.post_count DESC, t.id DESC', new: 't.id DESC' }[String(req.query.sort)] ?? 't.pinned DESC, t.last_post_at DESC, t.id DESC';
    const offset = Math.max(0, parseInt(req.query.offset) || 0);
    const limit = Math.min(PAGE, Math.max(1, parseInt(req.query.limit) || PAGE));
    const W = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [total, rows] = await Promise.all([
      q(`SELECT COUNT(*) n FROM forum_threads t JOIN users u ON u.id = t.user_id ${W}`).get(...p),
      q(`SELECT t.*, ${AUTHOR},
          (SELECT substr(fp.body, 1, 220) FROM forum_posts fp WHERE fp.thread_id = t.id AND fp.deleted = 0 AND fp.hidden = 0 ORDER BY fp.id LIMIT 1) AS excerpt
        FROM forum_threads t JOIN users u ON u.id = t.user_id ${W} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`).all(...p),
    ]);
    res.json({ total: total.n, items: rows.map(shapeThread) });
  });

  app.get('/api/forum/threads/:id', async (req, res) => {
    const id = idOf(req.params.id);
    if (!id) return bad(res, 404, 'not found');
    const [v, t] = await Promise.all([viewer(req), getThread(id)]);
    if (!t || (t.hidden && !v.mod)) return bad(res, 404, 'not found', 'This thread does not exist or was removed.');
    const [posts, question] = await Promise.all([
      getPosts(id, v.uid, !!t.question_id),
      t.question_id ? q(`SELECT qq.id, qq.stem, EXISTS (SELECT 1 FROM attempts a WHERE a.user_id = ? AND a.question_id = qq.id) AS attempted
        FROM questions qq WHERE qq.id = ?`).get(v.uid, t.question_id) : null,
    ]);
    res.json({
      thread: shapeThread(t), posts: await withExtras(posts, v),
      question: question ? { id: question.id, stem: question.stem, attempted: !!question.attempted } : null,
      viewer: { role: v.role },
    });
  });

  // ---------------------------------------------------------------- posting
  app.post('/api/forum/threads', async (req, res) => {
    const v = await viewer(req);
    const b = req.body ?? {};
    const category = String(b.category ?? ''), title = clean(b.title, MAX.title).replace(/\s+/g, ' '), body = clean(b.body, MAX.body);
    if (!POSTABLE.has(category)) return bad(res, 400, 'bad category', 'Choose a category.');
    if (title.length < 5) return bad(res, 400, 'title too short', 'Give the thread a title of at least 5 characters.');
    if (body.length < 2) return bad(res, 400, 'body required', 'Write something in the post.');
    const slow = await slowDown(v, true);
    if (slow) return bad(res, 429, 'too_fast', slow);
    const id = await tx(db, async () => {
      const tid = Number((await q('INSERT INTO forum_threads (user_id, category, title, post_count, tags) VALUES (?,?,?,1,?)').run(v.uid, category, title, tagCol(parseTags(b.tags)))).lastInsertRowid);
      await q('INSERT INTO forum_posts (thread_id, user_id, body) VALUES (?,?,?)').run(tid, v.uid, body);
      return tid;
    });
    res.status(201).json({ id });
  });

  app.post('/api/forum/threads/:id/posts', async (req, res) => {
    const id = idOf(req.params.id);
    const [v, t] = await Promise.all([viewer(req), id ? getThread(id) : null]);
    if (!t || (t.hidden && !v.mod)) return bad(res, 404, 'not found', 'This thread does not exist or was removed.');
    if (t.locked && !v.mod) return bad(res, 403, 'locked', 'This thread is locked.');
    const body = clean(req.body?.body, MAX.body);
    if (body.length < 2) return bad(res, 400, 'body required', 'Write something first.');
    const slow = await slowDown(v, false);
    if (slow) return bad(res, 429, 'too_fast', slow);
    res.status(201).json({ id: await addPost(id, v.uid, body) });
  });

  // a question's discussion: the thread is created with its first post
  const questionThread = (qid) => q('SELECT * FROM forum_threads WHERE question_id = ?').get(qid);
  app.get('/api/forum/questions/:qid', async (req, res) => {
    const qid = idOf(req.params.qid);
    if (!qid) return bad(res, 404, 'not found');
    const [v, t] = await Promise.all([viewer(req), questionThread(qid)]);
    if (!t || (t.hidden && !v.mod)) return res.json({ thread: null, posts: [], viewer: { role: v.role } });
    const posts = await getPosts(t.id, v.uid, true);
    res.json({ thread: { id: t.id, locked: !!t.locked, postCount: t.post_count }, posts: await withExtras(posts, v), viewer: { role: v.role } });
  });

  app.post('/api/forum/questions/:qid/posts', async (req, res) => {
    const qid = idOf(req.params.qid);
    const [v, qq] = await Promise.all([viewer(req), qid ? q('SELECT id, stem FROM questions WHERE id = ?').get(qid) : null]);
    if (!qq) return bad(res, 404, 'not found', 'Question not found.');
    const body = clean(req.body?.body, MAX.body);
    if (body.length < 2) return bad(res, 400, 'body required', 'Write something first.');
    const kind = req.body?.dispute === true ? 'dispute' : 'post';
    let t = await questionThread(qid);
    if (t && ((t.hidden || t.locked) && !v.mod)) return bad(res, 403, 'locked', 'This discussion is closed.');
    const slow = await slowDown(v, false);
    if (slow) return bad(res, 429, 'too_fast', slow);
    if (!t) {
      const stem = String(qq.stem).replace(/\s+/g, ' ').trim();
      const title = stem.length > 120 ? stem.slice(0, 117) + '…' : stem;
      await q("INSERT OR IGNORE INTO forum_threads (user_id, category, question_id, title) VALUES (?, 'question', ?, ?)").run(v.uid, qid, title || `Question ${qid}`);
      t = await questionThread(qid);           // another request may have created it first
    }
    res.status(201).json({ id: await addPost(t.id, v.uid, body, kind), threadId: t.id });
  });

  // ---------------------------------------------------------------- one post
  app.patch('/api/forum/posts/:id', async (req, res) => {
    const id = idOf(req.params.id);
    const [v, p] = await Promise.all([viewer(req), id ? getPost(id) : null]);
    if (!p || p.deleted) return bad(res, 404, 'not found');
    if (p.user_id !== v.uid) return bad(res, 403, 'forbidden', 'You can only edit your own posts.');
    if (p.hidden) return bad(res, 403, 'hidden', 'A moderator hid this post.');
    const body = clean(req.body?.body, MAX.body);
    if (body.length < 2) return bad(res, 400, 'body required', 'Write something first.');
    await q('UPDATE forum_posts SET body = ?, edited_at = CURRENT_TIMESTAMP WHERE id = ?').run(body, id);
    res.json({ ok: true });
  });

  app.delete('/api/forum/posts/:id', async (req, res) => {
    const id = idOf(req.params.id);
    const [v, p] = await Promise.all([viewer(req), id ? getPost(id) : null]);
    if (!p || p.deleted) return bad(res, 404, 'not found');
    if (p.user_id !== v.uid && !v.mod) return bad(res, 403, 'forbidden', 'You can only delete your own posts.');
    await q('UPDATE forum_posts SET deleted = 1 WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  async function vote(req, res, on) {
    const id = idOf(req.params.id);
    const [v, p] = await Promise.all([viewer(req), id ? getPost(id) : null]);
    if (!p || p.deleted || (p.hidden && !v.mod)) return bad(res, 404, 'not found');
    if (p.user_id === v.uid) return bad(res, 400, 'own post', 'You cannot upvote your own post.');
    if (on) await q('INSERT OR IGNORE INTO forum_votes (user_id, post_id) VALUES (?,?)').run(v.uid, id);
    else await q('DELETE FROM forum_votes WHERE user_id = ? AND post_id = ?').run(v.uid, id);
    await q('UPDATE forum_posts SET score = (SELECT COUNT(*) FROM forum_votes WHERE post_id = ?) WHERE id = ?').run(id, id);
    await q('UPDATE forum_threads SET score = (SELECT COALESCE(SUM(score), 0) FROM forum_posts WHERE thread_id = ?) WHERE id = ?').run(p.thread_id, p.thread_id);
    const r = await q('SELECT score FROM forum_posts WHERE id = ?').get(id);
    res.json({ score: r.score, voted: on });
  }
  app.put('/api/forum/posts/:id/vote', (req, res) => vote(req, res, true));
  app.delete('/api/forum/posts/:id/vote', (req, res) => vote(req, res, false));

  /** a post people may interact with: not deleted, not hidden, thread visible */
  async function livePost(req, res) {
    const id = idOf(req.params.id);
    const [v, p] = await Promise.all([viewer(req), id ? getPost(id) : null]);
    if (!p || p.deleted || ((p.hidden || p.t_hidden) && !v.mod)) { bad(res, 404, 'not found'); return null; }
    return { v, p, id };
  }

  app.put('/api/forum/posts/:id/reactions', async (req, res) => {
    const x = await livePost(req, res); if (!x) return;
    const emoji = String(req.body?.emoji ?? '');
    if (!REACTIONS.includes(emoji)) return bad(res, 400, 'bad emoji', 'Pick one of the listed reactions.');
    const on = req.body?.on !== false;
    if (on) await q('INSERT OR IGNORE INTO forum_reactions (user_id, post_id, emoji) VALUES (?,?,?)').run(x.v.uid, x.id, emoji);
    else await q('DELETE FROM forum_reactions WHERE user_id = ? AND post_id = ? AND emoji = ?').run(x.v.uid, x.id, emoji);
    const [post] = await withExtras(await q(`SELECT p.*, ${AUTHOR}, NULL AS voted FROM forum_posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?`).all(x.id), x.v);
    res.json({ reactions: post.reactions });
  });

  app.post('/api/forum/posts/:id/comments', async (req, res) => {
    const x = await livePost(req, res); if (!x) return;
    if (x.p.locked && !x.v.mod) return bad(res, 403, 'locked', 'This thread is locked.');
    const body = clean(req.body?.body, MAX.comment).replace(/\n{2,}/g, '\n');
    if (body.length < 1) return bad(res, 400, 'body required', 'Write a comment first.');
    if (!x.v.mod) {
      const since = sqlTime(Date.now() - RATE.minutes * 60e3);
      const n = await q('SELECT COUNT(*) n FROM forum_comments WHERE user_id = ? AND created_at >= ?').get(x.v.uid, since);
      if (n.n >= RATE.posts * 2) return bad(res, 429, 'too_fast', `You can comment ${RATE.posts * 2} times every ${RATE.minutes} minutes. Please wait a little.`);
    }
    const id = Number((await q('INSERT INTO forum_comments (post_id, user_id, body) VALUES (?,?,?)').run(x.id, x.v.uid, body)).lastInsertRowid);
    res.status(201).json({ id });
  });

  app.delete('/api/forum/comments/:id', async (req, res) => {
    const id = idOf(req.params.id);
    const [v, c] = await Promise.all([viewer(req), id ? q('SELECT id, user_id, deleted FROM forum_comments WHERE id = ?').get(id) : null]);
    if (!c || c.deleted) return bad(res, 404, 'not found');
    if (c.user_id !== v.uid && !v.mod) return bad(res, 403, 'forbidden', 'You can only delete your own comments.');
    await q('UPDATE forum_comments SET deleted = 1 WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------- people
  app.get('/api/users/:username', async (req, res) => {
    const name = clean(req.params.username, 30).replace(/^@/, '');
    const u = await q(`SELECT id AS user_id, username AS a_username, name AS a_name, avatar_url AS a_avatar, role AS a_role, email AS a_email, email_verified AS a_ev,
        bio, location, target_exam, created_at FROM users WHERE lower(username) = lower(?)`).get(name);
    if (!u) return bad(res, 404, 'not found', `No one is called @${name}.`);
    const [th, po, likes] = await Promise.all([
      q('SELECT COUNT(*) n FROM forum_threads WHERE user_id = ? AND hidden = 0 AND question_id IS NULL').get(u.user_id),
      q('SELECT COUNT(*) n FROM forum_posts WHERE user_id = ? AND deleted = 0 AND hidden = 0').get(u.user_id),
      q('SELECT COALESCE(SUM(score), 0) n FROM forum_posts WHERE user_id = ? AND deleted = 0').get(u.user_id),
    ]);
    res.json({
      ...author(u), bio: u.bio ?? '', location: u.location ?? '', targetExam: u.target_exam ?? '', joinedAt: u.created_at,
      stats: { threads: Number(th.n), posts: Number(po.n), likes: Number(likes.n) }, me: u.user_id === req.uid,
    });
  });

  app.post('/api/forum/posts/:id/report', async (req, res) => {
    const id = idOf(req.params.id);
    const [v, p] = await Promise.all([viewer(req), id ? getPost(id) : null]);
    if (!p || p.deleted) return bad(res, 404, 'not found');
    if (p.user_id === v.uid) return bad(res, 400, 'own post', 'You cannot report your own post.');
    await q('INSERT OR IGNORE INTO forum_reports (user_id, post_id, reason) VALUES (?,?,?)').run(v.uid, id, clean(req.body?.reason, MAX.reason));
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------- moderation
  const modOnly = async (req, res) => {
    const v = await viewer(req);
    if (!v.mod) { bad(res, 403, 'forbidden', 'Moderators only.'); return null; }
    return v;
  };

  app.put('/api/forum/threads/:id', async (req, res) => {
    const id = idOf(req.params.id);
    const [v, t] = await Promise.all([viewer(req), id ? getThread(id) : null]);
    if (!t || (t.hidden && !v.mod)) return bad(res, 404, 'not found');
    const b = req.body ?? {};
    const sets = [], p = [];
    if (typeof b.title === 'string') {
      if (t.user_id !== v.uid && !v.mod) return bad(res, 403, 'forbidden', 'You can only rename your own threads.');
      if (t.question_id) return bad(res, 400, 'question thread', 'A question discussion keeps the question as its title.');
      const title = clean(b.title, MAX.title).replace(/\s+/g, ' ');
      if (title.length < 5) return bad(res, 400, 'title too short', 'Give the thread a title of at least 5 characters.');
      sets.push('title = ?'); p.push(title);
    }
    if (b.tags !== undefined) {
      if (t.user_id !== v.uid && !v.mod) return bad(res, 403, 'forbidden', 'You can only change the tags of your own threads.');
      sets.push('tags = ?'); p.push(tagCol(parseTags(b.tags)));
    }
    for (const k of ['pinned', 'locked', 'hidden']) {
      if (typeof b[k] !== 'boolean') continue;
      if (!v.mod) return bad(res, 403, 'forbidden', 'Moderators only.');
      sets.push(`${k} = ?`); p.push(b[k] ? 1 : 0);
    }
    if (!sets.length) return bad(res, 400, 'nothing to change');
    await q(`UPDATE forum_threads SET ${sets.join(', ')} WHERE id = ?`).run(...p, id);
    res.json(shapeThread(await getThread(id)));
  });

  app.put('/api/forum/posts/:id/hidden', async (req, res) => {
    const v = await modOnly(req, res); if (!v) return;
    const id = idOf(req.params.id);
    if (!id || !await q('SELECT 1 FROM forum_posts WHERE id = ?').get(id)) return bad(res, 404, 'not found');
    const hidden = req.body?.hidden === true;
    await q('UPDATE forum_posts SET hidden = ? WHERE id = ?').run(hidden ? 1 : 0, id);
    if (hidden) await q('UPDATE forum_reports SET resolved_at = CURRENT_TIMESTAMP, resolved_by = ? WHERE post_id = ? AND resolved_at IS NULL').run(v.uid, id);
    res.json({ ok: true });
  });

  app.get('/api/forum/mod', async (req, res) => {
    const v = await modOnly(req, res); if (!v) return;
    const [reports, disputes, mods] = await Promise.all([
      q(`SELECT p.id, p.body, p.hidden, p.thread_id, p.created_at, p.user_id, ${AUTHOR}, t.title AS t_title,
          COUNT(r.id) AS reports, MIN(r.created_at) AS first_at
        FROM forum_reports r JOIN forum_posts p ON p.id = r.post_id JOIN users u ON u.id = p.user_id JOIN forum_threads t ON t.id = p.thread_id
        WHERE r.resolved_at IS NULL AND p.deleted = 0
        GROUP BY p.id, p.body, p.hidden, p.thread_id, p.created_at, p.user_id, u.username, u.name, u.avatar_url, u.role, u.email, u.email_verified, t.title
        ORDER BY reports DESC, first_at LIMIT 100`).all(),
      q(`SELECT p.id, p.body, p.thread_id, p.created_at, p.user_id, ${AUTHOR}, t.question_id, t.title AS t_title
        FROM forum_posts p JOIN users u ON u.id = p.user_id JOIN forum_threads t ON t.id = p.thread_id
        WHERE p.kind = 'dispute' AND p.resolved_at IS NULL AND p.deleted = 0 ORDER BY p.id LIMIT 100`).all(),
      q(`SELECT id AS user_id, username AS a_username, name AS a_name, avatar_url AS a_avatar, role AS a_role, email AS a_email, email_verified AS a_ev
        FROM users WHERE role IN ('moderator', 'admin') ORDER BY name`).all(),
    ]);
    const reasons = reports.length ? await q(`SELECT post_id, reason FROM forum_reports WHERE resolved_at IS NULL AND reason <> ''
        AND post_id IN (${reports.map(() => '?').join(',')})`).all(...reports.map((r) => r.id)) : [];
    res.json({
      reports: reports.map((r) => ({ postId: r.id, threadId: r.thread_id, threadTitle: r.t_title, body: r.body, hidden: !!r.hidden, author: author(r),
        reports: r.reports, reasons: reasons.filter((x) => x.post_id === r.id).map((x) => x.reason), createdAt: r.created_at })),
      disputes: disputes.map((r) => ({ postId: r.id, threadId: r.thread_id, questionId: r.question_id, title: r.t_title, body: r.body, author: author(r), createdAt: r.created_at })),
      moderators: mods.map(author),
      viewer: { role: v.role },
    });
  });

  app.post('/api/forum/mod/reports/:postId', async (req, res) => {
    const v = await modOnly(req, res); if (!v) return;
    const id = idOf(req.params.postId);
    if (!id) return bad(res, 404, 'not found');
    if (req.body?.action === 'hide') await q('UPDATE forum_posts SET hidden = 1 WHERE id = ?').run(id);
    await q('UPDATE forum_reports SET resolved_at = CURRENT_TIMESTAMP, resolved_by = ? WHERE post_id = ? AND resolved_at IS NULL').run(v.uid, id);
    res.json({ ok: true });
  });

  app.post('/api/forum/mod/disputes/:postId', async (req, res) => {
    const v = await modOnly(req, res); if (!v) return;
    const id = idOf(req.params.postId);
    if (!id) return bad(res, 404, 'not found');
    await q("UPDATE forum_posts SET resolved_at = CURRENT_TIMESTAMP WHERE id = ? AND kind = 'dispute'").run(id);
    res.json({ ok: true });
  });

  // admins appoint and remove moderators
  app.put('/api/forum/mod/roles', async (req, res) => {
    const v = await viewer(req);
    if (!v.admin) return bad(res, 403, 'forbidden', 'Admins only.');
    const username = clean(req.body?.username, 30).replace(/^@/, '');
    const role = req.body?.role;
    if (role !== 'moderator' && role !== 'user') return bad(res, 400, 'bad role');
    const u = await q('SELECT id, role FROM users WHERE lower(username) = lower(?)').get(username);
    if (!u) return bad(res, 404, 'no such user', `No user is called @${username}.`);
    if (u.role === 'admin') return bad(res, 400, 'admin', 'Admins cannot be changed here.');
    await q('UPDATE users SET role = ? WHERE id = ?').run(role, u.id);
    res.json({ ok: true });
  });
}
