/**
 * Exams a question appeared in. question_sources.board is free text from the source books, so one exam is spelled
 * many ways ("UPPCS", "U.P.P.C.S", "U.P. P.C.S", "UP.P.C.S"...). examOf() folds every spelling into one exam;
 * the stage (Prelims / Mains / other) comes from the stage column or a "(Pre)" in the board name.
 */
const RULES = [
  // order matters: the specific names first ("U.P.P.C.S. Lower" is Lower Subordinate, not PCS)
  [/^(UPPCSLOWER|UPLOWER)/, 'up-lower', 'UP Lower Subordinate'],
  [/^(UTT[A-Z]*KHAND|UTTARANCHAL)LOWER/, 'uk-lower', 'Uttarakhand Lower Subordinate'],
  [/^(UTT[A-Z]*KHAND|UTTARANCHAL)UDA/, 'uk-uda', 'Uttarakhand UDA/LDA'],
  [/^(UTT[A-Z]*KHAND|UTTARANCHAL)/, 'uk-pcs', 'Uttarakhand PCS'],
  [/^UPUDA/, 'up-uda', 'UP UDA/LDA'],
  [/^UPROARO/, 'up-roaro', 'UP RO/ARO'],
  [/^UPBEO/, 'up-beo', 'UP BEO'],
  [/^(UPP(CS|SC)|UPGIC)/, 'uppcs', 'UPPCS'],
  [/^BPSCTEACHER/, 'bpsc-tre', 'BPSC TRE (Teacher)'],
  [/^BPSCCDPO/, 'bpsc-cdpo', 'BPSC CDPO'],
  [/^BPSC(BLOCK|ASSISTANT|AUDITOR|OTHER)/, 'bpsc-other', 'BPSC (other posts)'],
  [/^(BPSC|BPCS|BPPCS)/, 'bpsc', 'BPSC'],
  [/^(UPSC)?CS?DS/, 'cds', 'UPSC CDS'],          // before UPSC: "UPSC CDS" is not Civil Services
  [/^(UPSC)?CAPF/, 'capf', 'UPSC CAPF'],
  [/^(IAS|UPSC)/, 'upsc', 'UPSC Civil Services'],
  [/^MP/, 'mppcs', 'MPPCS'],
  [/^(RAS|RAJ)/, 'ras', 'RAS (Rajasthan)'],
  [/^(CH[A-Z]*GARH|CGPSC)/, 'cgpsc', 'Chhattisgarh PCS'],
  [/^(JHARKHAND|JPSC)/, 'jpsc', 'Jharkhand PCS'],
];

/** { slug, name } for a raw board, or null when it is unknown */
export function examOf(board) {
  const k = String(board ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  for (const [re, slug, name] of RULES) if (re.test(k)) return { slug, name };
  return null;
}

export const STAGES = { pre: 'Prelims', mains: 'Mains' };
/** SQL expression for a source row's stage: 'pre' | 'mains' | 'other' (alias x = question_sources) */
export const STAGE_SQL = `CASE WHEN x.stage = 'Pre' OR x.board LIKE '%(Pre)%' THEN 'pre' WHEN x.stage = 'Mains' THEN 'mains' ELSE 'other' END`;

/** one choice per state: every exam that state's commission set (UPSC counts as the central one) */
export const GROUPS = [
  ['up-all', 'Uttar Pradesh (UPPSC)', ['uppcs', 'up-lower', 'up-roaro', 'up-uda', 'up-beo']],
  ['bihar-all', 'Bihar (BPSC)', ['bpsc', 'bpsc-tre', 'bpsc-cdpo', 'bpsc-other']],
  ['upsc-all', 'UPSC (Civil Services)', ['upsc']],
  ['cds-all', 'UPSC CDS', ['cds']],
  ['capf-all', 'UPSC CAPF', ['capf']],
  ['raj-all', 'Rajasthan (RPSC)', ['ras']],
  ['mp-all', 'Madhya Pradesh (MPPSC)', ['mppcs']],
  ['uk-all', 'Uttarakhand (UKPSC)', ['uk-pcs', 'uk-uda', 'uk-lower']],
  ['cg-all', 'Chhattisgarh (CGPSC)', ['cgpsc']],
  ['jh-all', 'Jharkhand (JPSC)', ['jpsc']],
];

const TTL = 10 * 60 * 1000;
const cache = new WeakMap();

/** exam slug -> { slug, name, boards[] }, built from the boards in the database (cached; boards only change on import) */
export async function examIndex(db) {
  const c = cache.get(db);
  if (c && Date.now() - c.at < TTL) return c.idx;
  const bySlug = new Map();
  for (const { board } of await db.prepare('SELECT DISTINCT board FROM question_sources').all()) {
    const e = examOf(board);
    if (!e) continue;
    if (!bySlug.has(e.slug)) bySlug.set(e.slug, { ...e, boards: [] });
    bySlug.get(e.slug).boards.push(board);
  }
  for (const [slug, name, members] of GROUPS) {
    const have = members.filter((m) => bySlug.has(m));
    if (!have.length) continue;
    bySlug.set(slug, { slug, name, group: true, members: have, boards: have.flatMap((m) => bySlug.get(m).boards) });
  }
  const idx = { bySlug, counts: new Map() };
  cache.set(db, { at: Date.now(), idx });
  return idx;
}

/**
 * WHERE fragment (alias q = questions) for "appeared in <exam> <stage> <year>"; all three must hold for the same paper.
 * Returns null when no source filter is asked for, or { error } for an unknown exam.
 */
export function sourceFilter({ exam, stage, year } = {}, idx) {
  const conds = [], p = [];
  const slugs = examList(exam);
  if (slugs.length) {
    const boards = [];
    for (const slug of slugs) {
      const e = idx?.bySlug.get(slug);
      if (!e) return { error: 'unknown exam' };
      boards.push(...e.boards);
    }
    conds.push(`x.board IN (${boards.map(() => '?').join(',')})`); p.push(...boards);
  }
  if (stage) {
    if (!(String(stage) in STAGES)) return { error: 'bad stage' };
    conds.push(`${STAGE_SQL} = ?`); p.push(String(stage));
  }
  if (year) { conds.push('x.year = ?'); p.push(Number(year)); }
  if (!conds.length) return null;
  const inner = conds.join(' AND ');   // the bare conditions on x, for queries over question_sources itself
  return { sql: `EXISTS (SELECT 1 FROM question_sources x WHERE x.question_id = q.id AND ${inner})`, inner, p };
}

/** one exam slug, a comma list or an array -> unique slugs */
export function examList(v) {
  const a = Array.isArray(v) ? v : typeof v === 'string' && v ? v.split(',') : [];
  return [...new Set(a.map((x) => String(x).trim()).filter(Boolean))];
}

/** "UPPCS Prelims 2015" / "UPPCS + BPSC" style label for titles */
export function examLabel({ exam, stage, year } = {}, idx) {
  const names = examList(exam).map((s) => idx?.bySlug.get(s)?.name).filter(Boolean);
  const head = names.length > 2 ? `${names.length} exams` : names.join(' + ');
  const y = Number(year) > 0 ? String(Number(year)) : '';
  return [head, head && STAGES[stage], y].filter(Boolean).join(' ');
}

/** years with question counts for an exam / stage choice (all exams when none), optionally inside some subjects */
export async function examYears(db, { exam, stage, subject } = {}) {
  const idx = await examIndex(db);
  const sf = sourceFilter({ exam, stage }, idx);
  if (sf?.error) return sf;
  const subjects = examList(subject);
  const where = ['x.year > 0'], p = [];
  if (sf) { where.push(sf.inner); p.push(...sf.p); }
  const join = subjects.length ? 'JOIN questions q ON q.id = x.question_id JOIN subjects s ON s.id = q.subject_id' : '';
  if (subjects.length) { where.push(`s.slug IN (${subjects.map(() => '?').join(',')})`); p.push(...subjects); }
  const rows = await db.prepare(`SELECT x.year AS year, COUNT(DISTINCT x.question_id) AS n FROM question_sources x ${join}
    WHERE ${where.join(' AND ')} GROUP BY x.year ORDER BY x.year DESC`).all(...p);
  return rows.map((r) => ({ year: Number(r.year), count: Number(r.n) }));
}

/** exams with question counts (distinct questions), optionally inside some subjects (slug, comma list or array) */
export async function examCounts(db, subject = '') {
  const idx = await examIndex(db);
  const subjects = examList(subject).sort();
  const key = subjects.join(',');
  if (idx.counts.has(key)) return idx.counts.get(key);
  const all = [...idx.bySlug.values()];
  // exams share no boards, and neither do groups, so each set is counted with one CASE pass
  const groups = await tally(db, all.filter((e) => e.group), subjects);
  const exams = await tally(db, all.filter((e) => !e.group), subjects);
  for (const g of groups) { g.group = true; g.members = idx.bySlug.get(g.slug).members.filter((m) => exams.some((e) => e.slug === m)); }
  const byCount = (a, b) => b.count - a.count || a.name.localeCompare(b.name);
  // states first (biggest first), then the single exams for anyone who wants one paper series
  const out = [...groups.filter((g) => g.members.length > 0).sort(byCount), ...exams.sort(byCount)];
  idx.counts.set(key, out);
  return out;
}

async function tally(db, entries, subjects) {
  if (!entries.length) return [];
  const caseP = [];
  const examCase = 'CASE ' + entries.map((e) => { caseP.push(...e.boards, e.slug); return `WHEN x.board IN (${e.boards.map(() => '?').join(',')}) THEN ?`; }).join(' ') + ' END';
  const join = subjects.length ? `JOIN questions q ON q.id = x.question_id JOIN subjects s ON s.id = q.subject_id WHERE s.slug IN (${subjects.map(() => '?').join(',')})` : '';
  const inner = `SELECT x.question_id, ${examCase} AS exam, ${STAGE_SQL} AS stg FROM question_sources x ${join}`;
  const p = [...caseP, ...subjects];
  const totals = await db.prepare(`SELECT exam, COUNT(DISTINCT question_id) AS n FROM (${inner}) t WHERE exam IS NOT NULL GROUP BY exam`).all(...p);
  const staged = await db.prepare(`SELECT exam, stg, COUNT(DISTINCT question_id) AS n FROM (${inner}) t WHERE exam IS NOT NULL AND stg <> 'other' GROUP BY exam, stg`).all(...p);
  const names = new Map(entries.map((e) => [e.slug, e.name]));
  const out = totals.map((r) => ({ slug: r.exam, name: names.get(r.exam), count: Number(r.n), pre: 0, mains: 0 }));
  const by = new Map(out.map((e) => [e.slug, e]));
  for (const r of staged) by.get(r.exam)[r.stg] = Number(r.n);
  return out;
}
