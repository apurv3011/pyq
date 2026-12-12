import type { ExamInfo } from '../types';

export interface ExamChoice { exam: string; stage: '' | 'pre' | 'mains' }
export const NO_EXAM: ExamChoice = { exam: '', stage: '' };

/** "Exam" and "Stage" selects, for use inside a .filters row. Counts are distinct questions. */
export function ExamPicker({ exams, value, onChange }: { exams?: ExamInfo[] | null; value: ExamChoice; onChange: (v: ExamChoice) => void }) {
  const e = exams?.find((x) => x.slug === value.exam);
  return (
    <>
      <label>Exam
        <select value={value.exam} onChange={(ev) => onChange({ exam: ev.target.value, stage: '' })}>
          <option value="">All exams</option>
          {exams?.map((x) => <option key={x.slug} value={x.slug}>{x.name} ({x.count.toLocaleString()})</option>)}
        </select>
      </label>
      <label>Stage
        <select value={value.stage} disabled={!e || (!e.pre && !e.mains)} onChange={(ev) => onChange({ ...value, stage: ev.target.value as ExamChoice['stage'] })}>
          <option value="">All stages</option>
          {e && e.pre > 0 && <option value="pre">Prelims ({e.pre.toLocaleString()})</option>}
          {e && e.mains > 0 && <option value="mains">Mains ({e.mains.toLocaleString()})</option>}
        </select>
      </label>
    </>
  );
}

/** adds exam / stage to URL or query params when set */
export function putExam(p: URLSearchParams | Record<string, string>, v: ExamChoice) {
  const set = (k: string, x: string) => (p instanceof URLSearchParams ? p.set(k, x) : (p[k] = x));
  if (v.exam) set('exam', v.exam);
  if (v.exam && v.stage) set('stage', v.stage);
  return p;
}
