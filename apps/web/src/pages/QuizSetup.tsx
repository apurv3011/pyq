import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { withReplace } from '../lib/startQuiz';
import { mmss } from '../lib/time';
import { ExamPicker, putExam, type ExamChoice } from '../lib/ExamPicker';
import type { Preview } from '../types';

const SIZES = [10, 20, 30, 50 , 100 , 150];
const KINDS: [string, string][] = [['', 'All types'], ['plain', 'Direct'], ['match', 'Match the following'], ['statements', 'Statements'], ['order', 'Arrange / chronology'], ['assertion', 'Assertion–Reason']];

export default function QuizSetup() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const subjects = useAsync(() => api.subjects(), []);
  const [picked, setPicked] = useState<string[]>(sp.get('subject') ? [sp.get('subject')!] : []);
  const [topics, setTopics] = useState<number[]>(sp.get('topic') ? [Number(sp.get('topic'))] : []);
  const [size, setSize] = useState(10);
  const [kind, setKind] = useState('');
  const [mode, setMode] = useState<'practice' | 'exam'>('practice');
  const [negative, setNegative] = useState(false);
  const [exam, setExam] = useState<ExamChoice>({ exam: sp.get('exam') ?? '', stage: (sp.get('stage') as ExamChoice['stage']) ?? '' });
  const [pv, setPv] = useState<Preview | null>(null);
  const [err, setErr] = useState('');
  const single = picked.length === 1 ? picked[0] : '';
  const detail = useAsync(() => (single ? api.subject(single) : Promise.resolve(null)), [single]);
  const exams = useAsync(() => api.exams(), []);

  useEffect(() => {
    const p: Record<string, string> = {};
    if (picked.length) p.subjects = picked.join(',');
    if (topics.length) p.topics = topics.join(',');
    if (kind) p.kind = kind;
    putExam(p, exam);
    api.preview(p).then(setPv).catch(() => setPv(null));
  }, [picked, topics, kind, exam]);

  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const n = Math.min(size, pv?.available ?? size);
  const start = async () => {
    setErr('');
    try {
      const r = await withReplace((replace) => api.createQuiz({ subjects: picked, topics: single ? topics : [], kind: kind || undefined, exam: exam.exam || undefined, stage: (exam.exam && exam.stage) || undefined, size, mode, negative: mode === 'exam' && negative, replace }));
      if (r) nav(`/quiz/${r.id}`);
    } catch (e) { setErr((e as Error).message); }
  };

  return (
    <>
      <p><Link to="/" className="back">← Overview</Link></p>
      <h2 className="h2">Take Quiz</h2>
      <p className="muted">Unattempted and previously wrong questions are picked first, then ones you already got right.</p>
      <h3 className="h3">Subjects <span className="muted">(none selected = all)</span></h3>
      <div className="chip-row">
        {subjects.data?.filter((s) => s.count > 0).map((s) => (
          <button key={s.slug} className={'chipbtn' + (picked.includes(s.slug) ? ' on' : '')}
            onClick={() => { setPicked(toggle(picked, s.slug)); setTopics([]); }}>{s.name} <small>{s.count.toLocaleString()}</small></button>
        ))}
      </div>
      {single && detail.data && (
        <>
          <h3 className="h3">Topics in {detail.data.subject.name} <span className="muted">(none selected = all)</span></h3>
          <div className="topic-pick">
            {detail.data.topics.map((t) => (
              <label key={t.id} className={topics.includes(t.id) ? 'on' : ''}>
                <input type="checkbox" checked={topics.includes(t.id)} onChange={() => setTopics(toggle(topics, t.id))} />
                <span>{t.name}</span><small>{t.count}</small>
              </label>
            ))}
          </div>
        </>
      )}
      <h3 className="h3">Mode</h3>
      <div className="mode-grid">
        <button className={'dcard mode' + (mode === 'practice' ? ' on' : '')} onClick={() => setMode('practice')}>
          <b>Practice</b><span>Feedback and explanation after every answer. No timer.</span>
        </button>
        <button className={'dcard mode' + (mode === 'exam' ? ' on' : '')} onClick={() => setMode('exam')}>
          <b>Exam</b><span>Timed, answers hidden until Submit, then a full review.</span>
        </button>
      </div>
      {mode === 'exam' && (
        <div className="exam-opts-row muted">
          <span>Timer: {n} × 72 s = <b>{mmss(n * 72)}</b> (Prelims pace)</span>
          <label><input type="checkbox" checked={negative} onChange={(e) => setNegative(e.target.checked)} /> Negative marking: −⅓ of a 2-mark question (0.66)</label>
        </div>
      )}
      <h3 className="h3">Exam, length and type</h3>
      <div className="filters">
        <label>Questions
          <select value={size} onChange={(e) => setSize(Number(e.target.value))}>{SIZES.map((x) => <option key={x} value={x}>{x}</option>)}</select>
        </label>
        <ExamPicker exams={exams.data} value={exam} onChange={setExam} />
        <label>Type
          <select value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
      </div>
      <p className="muted">{pv ? <>{pv.available.toLocaleString()} questions match · {pv.unattempted.toLocaleString()} new · {pv.toFix.toLocaleString()} to fix</> : '…'}</p>
      {err && <p className="err">{err}</p>}
      <button className="btn light big" disabled={!pv || pv.available === 0} onClick={start}>Start {n}-question {mode === 'exam' ? 'exam' : 'quiz'}</button>
    </>
  );
}
