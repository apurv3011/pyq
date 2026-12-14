import { api } from '../api';
import type { ExamInfo } from '../types';
import { useAsync } from './useAsync';

export interface ExamChoice { exam: string; stage: '' | 'pre' | 'mains'; year: string }
export const NO_EXAM: ExamChoice = { exam: '', stage: '', year: '' };
export const STAGE_NAMES = { pre: 'Prelims', mains: 'Mains' } as const;

/** reads exam / stage / year from URL params */
export function examFromParams(sp: URLSearchParams): ExamChoice {
  const st = sp.get('stage');
  return { exam: sp.get('exam') ?? '', stage: st === 'pre' || st === 'mains' ? st : '', year: sp.get('year') ?? '' };
}

/** years (newest first, with question counts) for an exam / stage choice; subject narrows the counts */
export function useExamYears(exam: string, stage: string, subject?: string) {
  return useAsync(() => api.examYears({ exam, stage: exam ? stage : '', subject: subject ?? '' }), [exam, exam ? stage : '', subject ?? '']);
}

/** "Exam", "Stage" and "Year" selects, for use inside a .filters row. Counts are distinct questions. */
export function ExamPicker({ exams, value, onChange, subject, stages = true }: {
  exams?: ExamInfo[] | null; value: ExamChoice; onChange: (v: ExamChoice) => void; subject?: string; stages?: boolean;
}) {
  const e = exams?.find((x) => x.slug === value.exam);
  const years = useExamYears(value.exam, value.stage, subject);
  // a year picked before is kept while the list still has it (e.g. after a stage change)
  const yearOk = !value.year || !years.data || years.data.some((y) => String(y.year) === value.year);
  return (
    <>
      <label>Exam
        <select value={value.exam} onChange={(ev) => onChange({ ...value, exam: ev.target.value, stage: '' })}>
          <option value="">All exams</option>
          {exams?.map((x) => <option key={x.slug} value={x.slug}>{x.name} ({x.count.toLocaleString()})</option>)}
        </select>
      </label>
      {stages && <label>Stage
        <select value={value.stage} disabled={!e || (!e.pre && !e.mains)} onChange={(ev) => onChange({ ...value, stage: ev.target.value as ExamChoice['stage'] })}>
          <option value="">All stages</option>
          {e && e.pre > 0 && <option value="pre">Prelims ({e.pre.toLocaleString()})</option>}
          {e && e.mains > 0 && <option value="mains">Mains ({e.mains.toLocaleString()})</option>}
        </select>
      </label>}
      <label>Year
        <select value={value.year} onChange={(ev) => onChange({ ...value, year: ev.target.value })}>
          <option value="">All years</option>
          {!yearOk && <option value={value.year}>{value.year} (none)</option>}
          {years.data?.map((y) => <option key={y.year} value={y.year}>{y.year} ({y.count.toLocaleString()})</option>)}
        </select>
      </label>
    </>
  );
}

/** adds exam / stage / year to URL or query params when set */
export function putExam(p: URLSearchParams | Record<string, string>, v: ExamChoice) {
  const set = (k: string, x: string) => (p instanceof URLSearchParams ? p.set(k, x) : (p[k] = x));
  if (v.exam) set('exam', v.exam);
  if (v.exam && v.stage) set('stage', v.stage);
  if (v.year) set('year', v.year);
  return p;
}
