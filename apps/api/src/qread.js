
const j = (s, d = null) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

/** full question objects for the given ids, in that order */
export async function readQuestions(db, uid, ids, { hideAnswers = new Set() } = {}) {
  if (!ids.length) return [];
  const ph = ids.map(() => '?').join(',');
  const rows = await db.prepare(`
    SELECT q.*, s.slug AS subject_slug, s.name AS subject_name, t.name AS topic_name,
           EXISTS(SELECT 1 FROM bookmarks b WHERE b.user_id = ${Number(uid)} AND b.question_id = q.id) AS bookmarked
    FROM questions q JOIN subjects s ON s.id = q.subject_id LEFT JOIN topics t ON t.id = q.topic_id
    WHERE q.id IN (${ph})`).all(...ids);
  const src = new Map();
  for (const r of await db.prepare(`SELECT question_id, board, stage, year, label FROM question_sources WHERE question_id IN (${ph}) ORDER BY year DESC`).all(...ids)) {
    if (!src.has(r.question_id)) src.set(r.question_id, []);
    src.get(r.question_id).push({ board: r.board, stage: r.stage, year: r.year, label: r.label });
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.filter((id) => byId.has(id)).map((id) => {
    const r = byId.get(id), hide = hideAnswers.has(id);
    return {
      id: r.id, subject: r.subject_slug, subjectName: r.subject_name, topicId: r.topic_id, topic: r.topic_name,
      stem: r.stem, kind: r.kind, payload: j(r.payload, {}), options: j(r.options, []),
      answer: hide ? null : r.answer, accepted: hide ? [] : j(r.accepted, []),
      explanation: hide ? null : r.explanation, notes: hide ? [] : j(r.notes, []),
      quality: r.quality, sourcePage: r.source_page, bookmarked: !!r.bookmarked, sources: src.get(r.id) ?? [], hidden: hide,
    };
  });
}
