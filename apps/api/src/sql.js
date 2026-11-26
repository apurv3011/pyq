/** newest attempt per question, for one user */
export const LATEST = (uid) => `SELECT a.* FROM attempts a WHERE a.user_id = ${Number(uid)}
  AND a.id = (SELECT MAX(id) FROM attempts WHERE user_id = a.user_id AND question_id = a.question_id)`;

/** Mistakes notebook: latest answer wrong, or skipped and not answered since. A later correct answer removes the question. */
export const NOTEBOOK = (uid) => `SELECT question_id FROM (${LATEST(uid)}) WHERE is_correct = 0
  UNION
  SELECT s.question_id FROM skips s WHERE s.user_id = ${Number(uid)}
    AND NOT EXISTS (SELECT 1 FROM attempts a WHERE a.user_id = s.user_id AND a.question_id = s.question_id AND a.created_at > s.created_at)`;

export const GRADABLE = "q.answer IS NOT NULL AND q.quality = 'ok'";
