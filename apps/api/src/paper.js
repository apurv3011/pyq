import { NOTEBOOK } from './sql.js';
import { readQuestions } from './qread.js';
import { pool } from './quiz.js';

const PICKS = ['random', 'unattempted', 'mistakes'];
const MAX_SIZE = 200;

/**
 * Printable practice papers: questions and options only, never answers.
 * Read-only. It does not create a quiz session or touch attempts, so it cannot
 * interrupt a quiz in progress or change the notebook / heatmap.
 */

const toList = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v ? v.split(',') : []);

/**
 * pool() filters plus "mistakes only".
 * Topics only narrow their own subject: pick Polity + History and tick two Polity topics, and
 * History is still included in full. (With no subject picked, topics filter strictly.)
 */
async function filters(db, uid, input) {
  const f = pool({ ...input, topics: [] });
  if (f.error) return f;
  const where = [f.where], p = [...f.p];

  const ids = toList(input.topics).map(Number).filter(Number.isInteger);
  let topicRows = [];
  if (ids.length) {
    topicRows = await db.prepare(`SELECT t.id, t.name, s.slug FROM topics t JOIN subjects s ON s.id = t.subject_id
      WHERE t.id IN (${ids.map(() => '?').join(',')})`).all(...ids);
    if (f.subjects.length) topicRows = topicRows.filter((t) => f.subjects.includes(t.slug));
  }
  const covered = [...new Set(topicRows.map((t) => t.slug))];
  if (topicRows.length) {
    const ph = (a) => a.map(() => '?').join(',');
    if (f.subjects.length) {
      where.push(`(q.topic_id IN (${ph(topicRows)}) OR s.slug NOT IN (${ph(covered)}))`);
      p.push(...topicRows.map((t) => t.id), ...covered);
    } else {
      where.push(`q.topic_id IN (${ph(topicRows)})`);
      p.push(...topicRows.map((t) => t.id));
    }
  } else if (ids.length) {
    where.push('1 = 0');   // topics were given but none of them belongs to the chosen subjects
  }

  if (input.pick === 'mistakes') where.push(`q.id IN (${NOTEBOOK(uid)})`);
  return { where: where.join(' AND '), p, subjects: f.subjects, topicRows, covered };
}

/** round-robin: every group gets an equal share; a group that runs out hands its share to the others */
export function allocate(size, available) {
  const take = available.map(() => 0);
  let left = size;
  while (left > 0) {
    let moved = false;
    for (let i = 0; i < available.length && left > 0; i++) {
      if (take[i] < available[i]) { take[i]++; left--; moved = true; }
    }
    if (!moved) break;
  }
  return take;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; }
  return a;
}

export function mountPaper(app, db) {
  const q = (sql) => db.prepare(sql);

  app.get('/api/papers/preview', async (req, res) => {
    const f = await filters(db, req.uid, req.query);
    if (f.error) return res.status(400).json({ error: f.error });
    const r = await q(`SELECT COUNT(*) AS available FROM questions q JOIN subjects s ON s.id = q.subject_id WHERE ${f.where}`).get(...f.p);
    res.json({ available: r.available });
  });

  app.post('/api/papers', async (req, res) => {
    const uid = req.uid;
    const b = req.body ?? {};
    if (b.pick != null && !PICKS.includes(b.pick)) return res.status(400).json({ error: 'bad pick' });
    const f = await filters(db, uid, b);
    if (f.error) return res.status(400).json({ error: f.error });
    const size = Math.min(MAX_SIZE, Math.max(1, parseInt(b.size) || 20));

    // one group per chosen topic, plus one per chosen subject that has no topic chosen
    let groups = [
      ...f.topicRows.map((t) => ({ col: 'q.topic_id', val: t.id })),
      ...f.subjects.filter((x) => !f.covered.includes(x)).map((val) => ({ col: 's.slug', val })),
    ];
    if (!groups.length) groups = [{}];
    const order = b.pick === 'unattempted'
      ? `CASE WHEN NOT EXISTS (SELECT 1 FROM attempts a WHERE a.user_id = ${Number(uid)} AND a.question_id = q.id) THEN 0 ELSE 1 END, RANDOM()`
      : 'RANDOM()';
    const lists = [];
    for (const g of groups) {
      const rows = await q(`SELECT q.id FROM questions q JOIN subjects s ON s.id = q.subject_id
        WHERE ${f.where}${g.col ? ` AND ${g.col} = ?` : ''} ORDER BY ${order} LIMIT ?`).all(...f.p, ...(g.col ? [g.val] : []), size);
      lists.push(rows.map((r) => r.id));
    }
    const take = allocate(size, lists.map((l) => l.length));
    const ids = shuffle(lists.flatMap((l, i) => l.slice(0, take[i])));
    if (!ids.length) return res.status(400).json({ error: 'no questions match these choices' });

    // answers are removed on the server, and only a fixed set of fields is copied out
    const rows = await readQuestions(db, uid, ids, { hideAnswers: new Set(ids) });
    const questions = rows.map((r) => ({
      id: r.id, subject: r.subject, subjectName: r.subjectName, topic: r.topic,
      stem: r.stem, kind: r.kind, payload: r.payload, options: r.options,
    }));

    const names = async (sql, vals) => (await Promise.all(vals.map(async (v) => (await q(sql).get(v))?.name))).filter(Boolean);
    const subjectNames = f.subjects.length ? await names('SELECT name FROM subjects WHERE slug = ?', f.subjects) : [];
    const topicNames = f.topicRows.map((t) => t.name);
    let title = 'Practice Paper · All subjects';
    if (topicNames.length === 1) title = `Practice Paper · ${topicNames[0]}`;
    else if (subjectNames.length === 1) title = `Practice Paper · ${subjectNames[0]}`;
    else if (subjectNames.length > 1) title = `Practice Paper · ${subjectNames.length} subjects`;

    res.json({
      title, generatedAt: new Date().toISOString(),
      subjects: subjectNames, topics: topicNames,
      requested: size, total: questions.length, questions,
    });
  });
}
