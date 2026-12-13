// Loads the six legacy datasets (legacy/*.html, legacy/uppcs-data.js) into the database.
// Idempotent: questions are keyed by source_hash, so re-running updates instead of duplicating.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb, tx } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { dbTarget, migrationDbTarget } from '../src/config.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const LEGACY = process.env.LEGACY_DIR || path.join(root, 'legacy');

// ---- pull `window.X = {...}` out of a file (string-aware brace matching)
function extract(file, marker) {
  const s = fs.readFileSync(file, 'utf8');
  let i = s.indexOf(marker);
  if (i < 0) throw new Error(`${marker} not found in ${file}`);
  i = s.indexOf('{', i);
  let depth = 0, inStr = false, esc = false;
  for (let k = i; k < s.length; k++) {
    const c = s[k];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(s.slice(i, k + 1));
  }
  throw new Error('unbalanced JSON in ' + file);
}

const SUBJECTS = [
  ['polity', 'Polity & Governance'], ['history', 'History'], ['geography', 'Geography'],
  ['science', 'General Science'], ['environment', 'Environment & Ecology'],
  ['economy', 'Economy & Social Development'], ['up-special', 'Uttar Pradesh Special'],
  ['mental-ability', 'General Mental Ability'], ['current-events', 'Current Events'],
  ['bihar-special', 'Bihar Special'],
];
const UPPCS_SUBJECT = ['polity', 'history', 'geography', 'science', 'environment', 'economy', 'up-special'];
const BPSC_SUBJECT = ['history', 'polity', 'geography', 'environment', 'economy', 'science', 'mental-ability', 'current-events', 'bihar-special'];

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
function hashOf(r) {
  const p = r.payload;
  const bits = [norm(r.stem).slice(0, 80)];
  for (const [, t] of p.s ?? []) bits.push(norm(t).slice(0, 40));
  for (const [, t] of [...(p.m?.l ?? []), ...(p.m?.r ?? [])]) bits.push(norm(t).slice(0, 20));
  if (p.ar) bits.push(norm(p.ar.a).slice(0, 40));
  bits.push(r.options.map(norm).join('|'));
  return crypto.createHash('sha1').update(bits.join('~')).digest('hex');
}
const score = (r) => (r.quality === 'ok' ? 3 : 0) + (r.explanation ? 2 : 0) + (r.kind !== 'plain' ? 1 : 0);

// ---- dataset adapters: each yields normalized records
function* uppcs() {
  const d = extract(path.join(LEGACY, 'uppcs-data.js'), 'window.UPPCS_DATA=');
  for (const q of d.questions) {
    const t = d.topics[q.t] ?? {};
    const xs = q.x ?? [], ys = q.y ?? [];
    yield {
      origin: 'uppcs', subject: UPPCS_SUBJECT[q.c], group: t.g || 'UPPCS syllabus', topic: t.n ?? 'General', q,
      sources: xs.map((x, i) => ({ board: d.exams[x]?.b ?? 'UPPCS', stage: d.exams[x]?.s ?? '', year: ys[i] ?? ys[0] ?? null, label: q.e ?? '' })),
    };
  }
}
function* flat(file, marker, origin, subjectOf, groupNames = []) {
  const d = extract(path.join(LEGACY, file), marker);
  const topics = new Map(d.topics.map((t) => [`${t.c ?? 0}:${t.t}`, t]));
  for (const q of d.questions) {
    const t = topics.get(`${q.c ?? 0}:${q.t}`) ?? {};
    const ex = d.exams[q.x] ?? {};
    yield {
      origin, subject: subjectOf(q), group: groupNames[q.c] ?? (origin === 'bpsc' ? 'BPSC syllabus' : ''), topic: t.n ?? 'General', q,
      sources: [{ board: String(ex.b ?? '').trim() || 'Unknown', stage: ex.s ?? '', year: q.y ?? null, label: q.e ?? '' }],
    };
  }
}

// ForumIAS PYQ Workbooks (UPSC CSE/CDS/CAPF + state PCS), parsed from the PDFs by tools/forumias.py
const FORUMIAS = process.env.FORUMIAS_FILE || path.join(root, 'data', 'forumias.json');
function* forumias() {
  if (!fs.existsSync(FORUMIAS)) return;
  const d = JSON.parse(fs.readFileSync(FORUMIAS, 'utf8'));
  for (const q of d.questions) {
    yield { origin: 'forumias', subject: q.subject, group: q.group, topic: q.topic, q, fuzzy: true,
      sources: q.sources.map((s) => ({ board: s.board, stage: s.stage ?? '', year: s.year ?? null, label: s.label ?? '' })) };
  }
}

// ---- near-duplicate detection: the same paper question reprinted by another book differs in spelling,
// spacing and punctuation, so the exact content hash misses it. Compare word sets instead.
const STOP = new Set('the of and in a an to is are which following given above below select correct answer using code codes from with by for on as at or be was were its it this that these those one only statements statement consider'.split(' '));
function words(r) {
  const p = r.payload, parts = [r.stem, ...r.options];
  for (const [, t] of p.s ?? []) parts.push(t);
  for (const [, t] of [...(p.m?.l ?? []), ...(p.m?.r ?? [])]) parts.push(t);
  if (p.ar) parts.push(p.ar.a, p.ar.r);
  for (const [a, b] of p.op ?? []) parts.push(a, b);
  const all = new Set(), opt = new Set();
  for (const t of parts.join(' ').toLowerCase().split(/[^a-z0-9]+/)) if (t.length > 1 && !STOP.has(t)) all.add(t);
  // option wording varies by book ("A-4 B-2" / "4 2", "1 and 2 only" / "1 and 2"), so drop the filler
  for (const t of r.options.join(' ').toLowerCase().split(/[^a-z0-9]+/)) if (t && !OPT_FILLER.has(t)) opt.add(t);
  return { all, opt };
}
const OPT_FILLER = new Set('a b c d e only the of above these and both all neither nor none more than one'.split(' '));
const jaccard = (a, b) => {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n / (a.size + b.size - n);
};
const yearsOf = (r) => new Set(r.sources.map((s) => s.year).filter(Boolean));

class NearIndex {
  constructor() { this.recs = []; this.post = new Map(); }
  add(r) {
    r.w ??= words(r);
    const id = this.recs.push(r) - 1;
    for (const t of r.w.all) { let l = this.post.get(t); if (!l) this.post.set(t, (l = [])); l.push(id); }
  }
  /** the best existing record that is the same question, or null */
  find(r) {
    r.w ??= words(r);
    const toks = [...r.w.all].filter((t) => this.post.has(t)).sort((a, b) => this.post.get(a).length - this.post.get(b).length).slice(0, 10);
    const hits = new Map();
    for (const t of toks) for (const id of this.post.get(t)) hits.set(id, (hits.get(id) ?? 0) + 1);
    const ys = yearsOf(r);
    let best = null, bestScore = 0;
    for (const [id, h] of hits) {
      if (h < Math.min(3, toks.length)) continue;
      const c = this.recs[id];
      const sim = jaccard(r.w.all, c.w.all);
      const optSim = jaccard(r.w.opt, c.w.opt);
      const sameYear = [...yearsOf(c)].some((y) => ys.has(y));
      // a shared exam year lets slightly noisier text through; options must agree either way
      const ok = optSim >= 0.6 && (sim >= 0.8 || (sameYear && sim >= 0.6));
      if (ok && sim > bestScore) { best = c; bestScore = sim; }
    }
    return best;
  }
}

function toRecord(r) {
  const q = r.q;
  const payload = {};
  for (const k of ['m', 's', 'ar', 'hd', 'tl', 'pc', 'op']) if (q[k] != null) payload[k] = q[k];
  const accepted = Array.isArray(q.aa) ? q.aa.filter((i) => i !== q.a) : [];
  return {
    ...r, stem: q.q, kind: q.kind ?? 'plain', payload, options: q.o,
    answer: Number.isInteger(q.a) && q.a >= 0 ? q.a : null, accepted, explanation: q.ex ?? null,
    notes: q.nt ?? null, page: q.pg ?? null, quality: q.bad ? 'corrupt' : 'ok',
  };
}

/**
 * fold a near-duplicate into the record already kept: its exam appearances are added and it fills a missing answer
 * or explanation. The kept record's hash (so its id, attempts and bookmarks) never changes; only when the kept text
 * is PDF-corrupt does the cleaner copy's text replace it.
 */
/** both copies have an answer and they mean different options (books word and order the options differently,
 * so b's answer is mapped onto the most similar of a's options) */
const optToks = (t) => new Set(String(t ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
/** index of the option in a that means b's answer (exact text first, then the most similar wording), or null */
function mapAnswer(a, b) {
  if (b.answer == null) return null;
  const want = norm(b.options[b.answer]);
  const exact = a.options.findIndex((o) => norm(o) === want);
  if (exact >= 0) return exact;
  if (a.answer != null && (norm(a.options[a.answer]) === want || a.answer === b.answer)) return a.answer;
  const wt = optToks(b.options[b.answer]);
  let best = null, bestSim = -1;
  a.options.forEach((o, i) => { const s = jaccard(optToks(o), wt) + (i === a.answer ? 1e-9 : 0); if (s > bestSim) { bestSim = s; best = i; } });
  return best;
}
const answersDiffer = (a, b) => a.answer != null && b.answer != null && mapAnswer(a, b) !== a.answer;
/** UPSC publishes official keys for CSE, CDS and CAPF, and the workbooks follow them */
const officialKey = (r) => r.sources.some((s) => /^UPSC\b/.test(s.board));

/**
 * a workbook copy disagrees with the answer we hold: for a UPSC paper the workbook (official key) wins,
 * otherwise the question is flagged for review. Returns true when it was flagged.
 */
function settleConflict(keep, r) {
  const official = r.origin === 'forumias' && officialKey(r) && r.answer != null;
  if (official && keep.conflict && !answersDiffer(keep, r)) { keep.conflict = false; return false; }   // the key settles an old disagreement
  if (!answersDiffer(keep, r)) return false;
  if (official) { keep.answer = mapAnswer(keep, r); keep.conflict = false; keep.officialFix = true; return false; }
  keep.conflict = true;
  return true;
}

function mergeNear(keep, r) {
  const have = new Set(keep.sources.map((s) => `${s.board}|${s.stage}|${s.year}`));
  for (const s of r.sources) if (!have.has(`${s.board}|${s.stage}|${s.year}`)) keep.sources.push(s);
  if (keep.quality === 'corrupt' && r.quality === 'ok') {
    Object.assign(keep, { stem: r.stem, kind: r.kind, payload: r.payload, options: r.options, answer: r.answer, accepted: r.accepted, quality: 'ok' });
  }
  if (keep.answer == null) keep.answer = r.answer;
  if (!keep.explanation && r.explanation) keep.explanation = r.explanation;
}

export async function importAll(db, log = console.log, { runMigrations = true, nearLog = null } = {}) {
  if (runMigrations) await migrate(db);
  const gens = [
    uppcs(),
    flat('polity.html', 'window.POL_DATA =', 'polity', () => 'polity'),
    flat('history.html', 'window.HIST_DATA =', 'history', () => 'history', ['Ancient History', 'Medieval History', 'Modern History']),
    flat('geography.html', 'window.GEO_DATA =', 'geography', () => 'geography', ['Physical & World', 'Indian Geography']),
    flat('science.html', 'window.SCI_DATA =', 'science', () => 'science', ['Physics', 'Chemistry', 'Biology']),
    flat('bpsc.html', 'window.BPSC_DATA =', 'bpsc', (q) => BPSC_SUBJECT[q.c]),
    forumias(),          // last: its questions merge into the ones above instead of duplicating them
  ];
  const byHash = new Map();
  const near = new NearIndex();
  let seen = 0, merged = 0, conflicts = 0, nearMerged = 0, pruned = 0;
  for (const g of gens) for (const raw of g) {
    seen++;
    const r = toRecord(raw);
    r.hash = hashOf(r);
    let prev = byHash.get(r.hash);
    if (!prev && raw.fuzzy) {
      const twin = near.find(r);
      if (twin) {
        nearMerged++;
        nearLog?.push({ keep: [twin.origin, twin.stem, twin.options, twin.answer], dup: [r.stem, r.options, r.answer], sim: jaccard(twin.w.all, r.w.all) });
        mergeNear(twin, r);
        if (settleConflict(twin, r)) conflicts++;
        continue;
      }
    }
    if (!prev) { byHash.set(r.hash, r); near.add(r); continue; }
    if (raw.fuzzy) {     // a workbook copy of a question we already hold: keep ours, add its exams and explanation
      merged++;
      mergeNear(prev, r);
      if (settleConflict(prev, r)) conflicts++;
      continue;
    }
    merged++;
    if (prev.answer !== r.answer && prev.answer != null && r.answer != null) { conflicts++; prev.conflict = true; }
    const keep = score(r) > score(prev) ? Object.assign(r, { sources: prev.sources }) : prev;
    keep.sources = [...prev.sources, ...(keep === prev ? r.sources : [])];
    keep.conflict = prev.conflict;
    if (keep.answer == null) keep.answer = (keep === prev ? r : prev).answer;   // fill a missing answer from the duplicate
    byHash.set(r.hash, keep);
  }

  /** multi-row INSERT in chunks, so a network database needs a handful of round trips instead of one per row */
  const insertMany = async (head, rows, width, chunk = 300) => {
    for (let o = 0; o < rows.length; o += chunk) {
      const part = rows.slice(o, o + chunk);
      await db.prepare(`${head} ${part.map(() => `(${Array(width).fill('?').join(',')})`).join(',')}`).run(...part.flat());
    }
  };

  await tx(db, async () => {
    let pos = 0;
    for (const [slug, name] of SUBJECTS) {
      await db.prepare('INSERT INTO subjects (slug, name, position) VALUES (?,?,?) ON CONFLICT(slug) DO UPDATE SET name = excluded.name, position = excluded.position').run(slug, name, pos++);
    }
    const subj = new Map((await db.prepare('SELECT id, slug FROM subjects').all()).map((r) => [r.slug, r.id]));

    const list = [...byHash.values()].filter((r) => subj.get(r.subject));
    const topicKeys = new Map();
    for (const r of list) topicKeys.set(`${subj.get(r.subject)}|${r.group}|${r.topic}|${r.origin}`, [subj.get(r.subject), r.group, r.topic, r.origin]);
    await insertMany('INSERT OR IGNORE INTO topics (subject_id, group_name, name, origin) VALUES', [...topicKeys.values()], 4);
    const topicId = new Map((await db.prepare('SELECT id, subject_id, group_name, name, origin FROM topics').all())
      .map((t) => [`${t.subject_id}|${t.group_name}|${t.name}|${t.origin}`, t.id]));

    const ids = new Map();
    for (let o = 0; o < list.length; o += 200) {
      const rows = list.slice(o, o + 200).map((r) => {
        const sid = subj.get(r.subject);
        return [sid, topicId.get(`${sid}|${r.group}|${r.topic}|${r.origin}`), r.stem, r.kind, JSON.stringify(r.payload), JSON.stringify(r.options), r.answer,
          JSON.stringify(r.accepted), r.explanation, r.notes ? JSON.stringify(r.notes) : null, r.page, r.conflict ? 'needs_review' : r.quality, r.hash, r.origin];
      });
      const out = await db.prepare(`INSERT INTO questions
        (subject_id, topic_id, stem, kind, payload, options, answer, accepted, explanation, notes, source_page, quality, source_hash, origin)
        VALUES ${rows.map(() => '(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').join(',')}
        ON CONFLICT(source_hash) DO UPDATE SET subject_id = excluded.subject_id, topic_id = excluded.topic_id, stem = excluded.stem, kind = excluded.kind,
          payload = excluded.payload, options = excluded.options, answer = excluded.answer, accepted = excluded.accepted, explanation = excluded.explanation,
          notes = excluded.notes, source_page = excluded.source_page, quality = excluded.quality
        RETURNING id, source_hash`).all(...rows.flat());
      for (const x of out) ids.set(x.source_hash, x.id);
    }
    const src = [];
    for (const r of list) for (const s of r.sources) src.push([ids.get(r.hash), s.board, s.stage, s.year, s.label]);
    await db.prepare('DELETE FROM question_sources').run();      // rebuilt from the data on every import, so re-running never duplicates rows with an empty year
    await insertMany('INSERT OR IGNORE INTO question_sources (question_id, board, stage, year, label) VALUES', src, 5);

    // a re-parse of the workbooks can change a question's text (so its hash): drop workbook rows the data no
    // longer has, unless someone has attempted, noted, bookmarked, skipped or quizzed on them
    const live = new Set(list.map((r) => r.hash));
    const inQuiz = new Set();
    for (const { question_ids } of await db.prepare('SELECT question_ids FROM quiz_sessions').all()) {
      try { for (const id of JSON.parse(question_ids)) inQuiz.add(Number(id)); } catch { /* ignore a malformed row */ }
    }
    const used = new Set((await db.prepare(`SELECT question_id FROM attempts UNION SELECT question_id FROM notes
      UNION SELECT question_id FROM bookmarks UNION SELECT question_id FROM skips`).all()).map((x) => Number(x.question_id)));
    const stale = (await db.prepare("SELECT id, source_hash FROM questions WHERE origin = 'forumias'").all())
      .filter((q) => !live.has(q.source_hash) && !used.has(Number(q.id)) && !inQuiz.has(Number(q.id))).map((q) => q.id);
    for (let o = 0; o < stale.length; o += 500) {
      const part = stale.slice(o, o + 500);
      await db.prepare(`DELETE FROM questions WHERE id IN (${part.map(() => '?').join(',')})`).run(...part);
    }
    pruned = stale.length;
  });
  const n = (await db.prepare('SELECT COUNT(*) n FROM questions').get()).n;
  const fixed = [...byHash.values()].filter((r) => r.officialFix).length;
  const flagged = [...byHash.values()].filter((r) => r.conflict).length;
  log(`read ${seen} records -> ${byHash.size} unique questions (${merged} exact and ${nearMerged} near duplicates merged, ${fixed} answers corrected to the official UPSC key, ${flagged} questions flagged for answer conflicts, ${pruned} obsolete workbook rows removed); db now holds ${n}`);
  return { seen, unique: byHash.size, merged, nearMerged, conflicts, pruned };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const migrationDb = await openDb(migrationDbTarget());
  try {
    await migrate(migrationDb);
  } finally {
    await migrationDb.close();
  }
  const db = await openDb(dbTarget());
  try {
    await importAll(db, console.log, { runMigrations: false });
  } finally {
    await db.close();
  }
}
