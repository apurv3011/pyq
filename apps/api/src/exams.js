/**
 * Exams a question appeared in. question_sources.board is free text from the source books, so one exam is spelled
 * many ways ("UPPCS", "U.P.P.C.S", "U.P. P.C.S", "UP.P.C.S"...). examOf() folds every spelling into one exam;
 * the stage (Prelims / Mains / other) comes from the stage column or a "(Pre)" in the board name.
 */
const RULES = [
  // order matters: the specific names first ("U.P.P.C.S. Lower" is Lower Subordinate, not PCS)
  [/^(UPPCSLOWER|UPLOWER)/, 'up-lower', 'UP Lower Subordinate'],
  [/^UTT[A-Z]*KHANDLOWER/, 'uk-lower', 'Uttarakhand Lower Subordinate'],
  [/^UTT[A-Z]*KHANDUDA/, 'uk-uda', 'Uttarakhand UDA/LDA'],
  [/^UTT[A-Z]*KHAND/, 'uk-pcs', 'Uttarakhand PCS'],
  [/^UPUDA/, 'up-uda', 'UP UDA/LDA'],
  [/^UPROARO/, 'up-roaro', 'UP RO/ARO'],
  [/^UPBEO/, 'up-beo', 'UP BEO'],
  [/^(UPP(CS|SC)|UPGIC)/, 'uppcs', 'UPPCS'],
  [/^BPSCTEACHER/, 'bpsc-tre', 'BPSC TRE (Teacher)'],
  [/^BPSCCDPO/, 'bpsc-cdpo', 'BPSC CDPO'],
  [/^BPSC(BLOCK|ASSISTANT|AUDITOR|OTHER)/, 'bpsc-other', 'BPSC (other posts)'],
  [/^(BPSC|BPCS|BPPCS)/, 'bpsc', 'BPSC'],
  [/^(IAS|UPSC)/, 'upsc', 'UPSC Civil Services'],
  [/^MP/, 'mppcs', 'MPPCS'],
  [/^(RAS|RAJ)/, 'ras', 'RAS (Rajasthan)'],
  [/^CH[A-Z]*GARH/, 'cgpsc', 'Chhattisgarh PCS'],
  [/^JHARKHAND/, 'jpsc', 'Jharkhand PCS'],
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
  if (exam) {
    const e = idx?.bySlug.get(String(exam));
    if (!e) return { error: 'unknown exam' };
    conds.push(`x.board IN (${e.boards.map(() => '?').join(',')})`); p.push(...e.boards);
  }
  if (stage) {
    if (!(String(stage) in STAGES)) return { error: 'bad stage' };
    conds.push(`${STAGE_SQL} = ?`); p.push(String(stage));
  }
  if (year) { conds.push('x.year = ?'); p.push(Number(year)); }
  if (!conds.length) return null;
  return { sql: `EXISTS (SELECT 1 FROM question_sources x WHERE x.question_id = q.id AND ${conds.join(' AND ')})`, p };
}

/** "UPPCS Prelims" style label for titles */
export function examLabel({ exam, stage } = {}, idx) {
  const e = exam ? idx?.bySlug.get(String(exam)) : null;
  return [e?.name, STAGES[stage]].filter(Boolean).join(' ');
}

/** exams with question counts (distinct questions), optionally inside one subject */
export async function examCounts(db, subject = '') {
  const idx = await examIndex(db);
  const key = String(subject);
  if (idx.counts.has(key)) return idx.counts.get(key);
  const exams = [...idx.bySlug.values()];
  if (!exams.length) return [];
  const caseP = [];
  const examCase = 'CASE ' + exams.map((e) => { caseP.push(...e.boards, e.slug); return `WHEN x.board IN (${e.boards.map(() => '?').join(',')}) THEN ?`; }).join(' ') + ' END';
  const join = subject ? 'JOIN questions q ON q.id = x.question_id JOIN subjects s ON s.id = q.subject_id WHERE s.slug = ?' : '';
  const inner = `SELECT x.question_id, ${examCase} AS exam, ${STAGE_SQL} AS stg FROM question_sources x ${join}`;
  const p = [...caseP, ...(subject ? [key] : [])];
  const totals = await db.prepare(`SELECT exam, COUNT(DISTINCT question_id) AS n FROM (${inner}) t WHERE exam IS NOT NULL GROUP BY exam`).all(...p);
  const staged = await db.prepare(`SELECT exam, stg, COUNT(DISTINCT question_id) AS n FROM (${inner}) t WHERE exam IS NOT NULL AND stg <> 'other' GROUP BY exam, stg`).all(...p);
  const out = totals.map((r) => ({ slug: r.exam, name: idx.bySlug.get(r.exam).name, count: Number(r.n), pre: 0, mains: 0 }));
  const by = new Map(out.map((e) => [e.slug, e]));
  for (const r of staged) by.get(r.exam)[r.stg] = Number(r.n);
  out.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  idx.counts.set(key, out);
  return out;
}
