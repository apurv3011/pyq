import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { withReplace } from '../lib/startQuiz';
import { mmss } from '../lib/time';
import { STAGE_NAMES, useExamYears } from '../lib/ExamPicker';
import type { Preview } from '../types';

const SIZES = [10, 20, 30, 50 , 100 , 150];
const KINDS: [string, string][] = [['', 'All types'], ['plain', 'Direct'], ['match', 'Match the following'], ['statements', 'Statements'], ['order', 'Arrange / chronology'], ['assertion', 'Assertion–Reason']];

export default function QuizSetup() {
  const [sp, setSp] = useSearchParams();
  // one page, two kinds: questions you choose, or Smart (your notebook, most-missed first)
  const smartOn = sp.get('type') === 'smart';
  const setSmart = (on: boolean) => { const p = new URLSearchParams(sp); if (on) p.set('type', 'smart'); else p.delete('type'); setSp(p, { replace: true }); };
  const home = useAsync(() => api.home(''), []);
  const queued = home.data?.smart.queued ?? null;
  const nav = useNavigate();
  const subjects = useAsync(() => api.subjects(), []);
  const [picked, setPicked] = useState<string[]>(sp.get('subject') ? [sp.get('subject')!] : []);
  const [topics, setTopics] = useState<number[]>(sp.get('topic') ? [Number(sp.get('topic'))] : []);
  const [size, setSize] = useState(10);
  const [kind, setKind] = useState('');
  const [mode, setMode] = useState<'practice' | 'exam'>('practice');
  const [negative, setNegative] = useState(false);
  const [examPicked, setExamPicked] = useState<string[]>(sp.get('exam')?.split(',').filter(Boolean) ?? []);
  const [stage, setStage] = useState<'' | 'pre' | 'mains'>((sp.get('stage') as 'pre' | 'mains') ?? '');
  const [year, setYear] = useState(sp.get('year') ?? '');
  const [pv, setPv] = useState<Preview | null>(null);
  const [err, setErr] = useState('');
  const single = picked.length === 1 ? picked[0] : '';
  const detail = useAsync(() => (single ? api.subject(single) : Promise.resolve(null)), [single]);
  const exams = useAsync(() => api.exams(picked.join(',') || undefined), [picked.join(',')]);
  // counts follow the chosen subjects; drop exams that no longer have any questions there
  useEffect(() => { if (exams.data) setExamPicked((cur) => cur.filter((x) => exams.data!.some((e) => e.slug === x))); }, [exams.data]);
  const oneExam = examPicked.length === 1 ? exams.data?.find((e) => e.slug === examPicked[0]) : undefined;
  const examQ = { exam: examPicked.join(',') || undefined, stage: (examPicked.length && stage) || undefined, year: year || undefined };
  const years = useExamYears(examPicked.join(','), stage, picked.join(','));
  const yearOk = !year || !years.data || years.data.some((y) => String(y.year) === year);

  useEffect(() => {
    const p: Record<string, string> = {};
    if (picked.length) p.subjects = picked.join(',');
    if (topics.length) p.topics = topics.join(',');
    if (kind) p.kind = kind;
    if (examQ.exam) p.exam = examQ.exam;
    if (examQ.stage) p.stage = examQ.stage;
    if (examQ.year) p.year = examQ.year;
    api.preview(p).then(setPv).catch(() => setPv(null));
  }, [picked, topics, kind, examQ.exam, examQ.stage, examQ.year]);

  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const n = smartOn ? Math.min(size, 50, queued ?? size) : Math.min(size, pv?.available ?? size);
  const start = async () => {
    setErr('');
    try {
      const r = smartOn
        ? await withReplace((replace) => api.smartQuiz(replace, { size: Math.min(size, 50), mode, negative: mode === 'exam' && negative }))
        : await withReplace((replace) => api.createQuiz({ subjects: picked, topics: single ? topics : [], kind: kind || undefined, ...examQ, size, mode, negative: mode === 'exam' && negative, replace }));
      if (r) nav(`/quiz/${r.id}`);
    } catch (e) { setErr((e as Error).message); }
  };

  const shownExams = exams.data ?? [];   // one choice per state
  const clear = (what: 'subjects' | 'topics' | 'exams') => {
    if (what === 'subjects') { setPicked([]); setTopics([]); }
    if (what === 'topics') setTopics([]);
    if (what === 'exams') { setExamPicked([]); setStage(''); setYear(''); }
  };
  const head = (title: string, count: number, what: 'subjects' | 'topics' | 'exams') => (
    <div className="qs-head">
      <h3>{title}</h3>
      <span className="muted">{count ? `${count} selected` : 'All'}</span>
      {count > 0 && <button className="m-link" onClick={() => clear(what)}>Clear</button>}
    </div>
  );

  return (
    <div className="qs">
      <header className="qs-top">
        <h1>Take Quiz</h1>
        <div className="seg qs-kind" role="tablist" aria-label="Quiz kind">
          <button role="tab" aria-selected={!smartOn} className={!smartOn ? 'on' : ''} onClick={() => setSmart(false)}>Choose questions</button>
          <button role="tab" aria-selected={smartOn} className={smartOn ? 'on' : ''} onClick={() => setSmart(true)}>
            Smart · fix mistakes{queued != null && <small>{queued.toLocaleString()}</small>}</button>
        </div>
        <p className="muted">{smartOn
          ? 'Questions you got wrong or skipped, the most-missed first. Get one right and it leaves the queue.'
          : 'Pick subjects, topics and exams. New and previously wrong questions come first.'}</p>
      </header>
      {!smartOn && <>

      <section className="qs-sec">
        {head('Subjects', picked.length, 'subjects')}
        <div className="chip-row">
          {subjects.data?.filter((s) => s.count > 0).map((s) => (
            <button key={s.slug} className={'chipbtn' + (picked.includes(s.slug) ? ' on' : '')}
              onClick={() => { setPicked(toggle(picked, s.slug)); setTopics([]); }}>{s.name} <small>{s.count.toLocaleString()}</small></button>
          ))}
        </div>
      </section>

      {single && detail.data && (
        <section className="qs-sec">
          {head(`Topics in ${detail.data.subject.name}`, topics.length, 'topics')}
          <div className="chip-row qs-scroll">
            {detail.data.topics.map((t) => (
              <button key={t.id} className={'chipbtn' + (topics.includes(t.id) ? ' on' : '')} onClick={() => setTopics(toggle(topics, t.id))}
                title={t.group || undefined}>{t.name} <small>{t.count}</small></button>
            ))}
          </div>
        </section>
      )}

      <section className="qs-sec">
        {head('Exam state', examPicked.length, 'exams')}
        <div className="chip-row">
          {shownExams.map((e) => (
            <button key={e.slug} className={'chipbtn' + (examPicked.includes(e.slug) ? ' on' : '')}
              title={e.group ? 'Every exam of this commission, Prelims and Mains' : undefined}
              onClick={() => setExamPicked(toggle(examPicked, e.slug))}>{e.name} <small>{e.count.toLocaleString()}</small></button>
          ))}
        </div>
        <div className="qs-line">
          {examPicked.length > 0 && (
            <div className="seg" role="group" aria-label="Stage">
              {(['', 'pre', 'mains'] as const).map((st) => {
                const c = oneExam && st ? oneExam[st] : null;
                if (c === 0) return null;
                return <button key={st} className={stage === st ? 'on' : ''} onClick={() => setStage(st)}>
                  {st ? STAGE_NAMES[st] : 'All stages'}{c != null && <small>{c.toLocaleString()}</small>}</button>;
              })}
            </div>
          )}
          <select className="qs-select" value={year} onChange={(e) => setYear(e.target.value)} aria-label="Year">
            <option value="">All years</option>
            {!yearOk && <option value={year}>{year} (none)</option>}
            {years.data?.map((y) => <option key={y.year} value={y.year}>{y.year} · {y.count.toLocaleString()}</option>)}
          </select>
        </div>
      </section>

      </>}
      {smartOn && queued === 0 && <p className="qs-empty muted">Nothing to fix yet. Smart Quiz fills up as soon as you get a question wrong or skip one.</p>}

      <section className="qs-sec qs-settings">
        <div>
          <h3>Mode</h3>
          <div className="seg" role="group" aria-label="Mode">
            <button className={mode === 'practice' ? 'on' : ''} onClick={() => setMode('practice')}>Practice</button>
            <button className={mode === 'exam' ? 'on' : ''} onClick={() => setMode('exam')}>Exam</button>
          </div>
          <p className="muted qs-hint">{mode === 'exam' ? 'Timed. Answers stay hidden until you submit.' : 'Answer and explanation after every question.'}</p>
          {mode === 'exam' && (
            <label className="qs-check"><input type="checkbox" checked={negative} onChange={(e) => setNegative(e.target.checked)} /> Negative marking (−0.66)</label>
          )}
        </div>
        <div>
          <h3>Questions</h3>
          <div className="seg" role="group" aria-label="Number of questions">
            {SIZES.filter((x) => !smartOn || x <= 50).map((x) => <button key={x} className={size === x ? 'on' : ''} onClick={() => setSize(x)}>{x}</button>)}
          </div>
        </div>
        {!smartOn && (
          <div>
            <h3>Type</h3>
            <select className="qs-select" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </div>
        )}
      </section>

      {err && <p className="err">{err}</p>}
      <div className="qs-bar">
        <span>
          {smartOn
            ? (queued == null ? <span className="muted">Counting…</span> : <><b>{queued.toLocaleString()}</b> <span className="muted">mistakes queued</span></>)
            : pv ? <><b>{pv.available.toLocaleString()}</b> match <span className="muted">· {pv.unattempted.toLocaleString()} new · {pv.toFix.toLocaleString()} to fix</span></> : <span className="muted">Counting…</span>}
          {mode === 'exam' && <span className="muted"> · {mmss(n * 72)} timer</span>}
        </span>
        <button className="m-btn" disabled={smartOn ? !queued : !pv || pv.available === 0} onClick={start}>
          Start {n}-question {smartOn ? 'Smart ' : ''}{mode === 'exam' ? 'exam' : 'quiz'} →</button>
      </div>
    </div>
  );
}
