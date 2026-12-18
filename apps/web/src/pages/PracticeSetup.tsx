import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { useExamYears } from '../lib/ExamPicker';
import { Loading } from '../lib/Shimmer';

const SIZES = [10, 20, 30, 50, 100];
const SHOW: [string, string][] = [['', 'All questions'], ['unattempted', 'Not attempted'], ['wrong', 'Last answer wrong']];

/** Practice, step 1: choose exam, year, subjects, topics and how many questions; the session runs at /practice?…&count=N */
export default function PracticeSetup() {
  const nav = useNavigate();
  const subjects = useAsync(() => api.subjects(), []);
  const [picked, setPicked] = useState<string[]>([]);
  const exams = useAsync(() => api.exams(picked.join(',') || undefined), [picked.join(',')]);
  const [exam, setExam] = useState('');
  const [year, setYear] = useState('');
  const [size, setSize] = useState(20);
  const [status, setStatus] = useState('');
  const [shuffle, setShuffle] = useState(true);
  const [match, setMatch] = useState<number | null>(null);
  const [topics, setTopics] = useState<number[]>([]);
  const years = useExamYears(exam, '', picked.join(','));
  const e = exams.data?.find((x) => x.slug === exam);
  // a chosen exam with no questions in the new subjects is dropped
  useEffect(() => { if (exam && exams.data && !e) setExam(''); }, [exams.data, exam, e]);
  const yearOk = !year || !years.data || years.data.some((y) => String(y.year) === year);

  const params = () => {
    const p = new URLSearchParams();
    if (picked.length) p.set('subject', picked.join(','));
    if (exam) p.set('exam', exam);
    if (year) p.set('year', year);
    if (topics.length) p.set('topic', topics.join(','));
    if (status) p.set('status', status);
    return p;
  };
  const key = params().toString();
  useEffect(() => {
    setMatch(null);
    const p = Object.fromEntries(params());
    let live = true;
    api.questions({ ...p, limit: '1' }).then((r) => live && setMatch(r.total)).catch(() => live && setMatch(0));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = match == null ? size : Math.min(size, match);
  const start = () => {
    const p = params();
    p.set('count', String(size));
    if (shuffle) p.set('seed', String(Date.now() % 100000));
    nav('/practice?' + p);
  };
  const toggle = (s: string) => {
    setPicked((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));
    setTopics([]);   // topics belong to the subjects picked before
  };
  const toggleTopic = (id: number) => setTopics((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  return (
    <div className="qs">
      <header className="qs-top">
        <h1>Practice</h1>
        <p className="muted">Pick an exam, year, subjects and topics. You see the answer and explanation after each one.</p>
      </header>

      <section className="qs-sec">
        <div className="qs-head"><h3>Exam and year</h3><span className="muted">{[e ? e.name : 'All exams', year || 'all years'].join(' · ')}</span>
          {(exam || year) && <button className="m-link" onClick={() => { setExam(''); setYear(''); }}>Clear</button>}</div>
        <div className="qs-line">
          <select className="qs-select qs-exam" value={exam} onChange={(ev) => setExam(ev.target.value)} aria-label="Exam">
            <option value="">All exams</option>
            {exams.data?.map((x) => <option key={x.slug} value={x.slug}>{x.name} · {x.count.toLocaleString()}</option>)}
          </select>
          <select className="qs-select" value={year} onChange={(ev) => setYear(ev.target.value)} aria-label="Year">
            <option value="">All years</option>
            {!yearOk && <option value={year}>{year} (none)</option>}
            {years.data?.map((y) => <option key={y.year} value={y.year}>{y.year} · {y.count.toLocaleString()}</option>)}
          </select>
        </div>
      </section>

      <section className="qs-sec">
        <div className="qs-head"><h3>Subjects</h3><span className="muted">{picked.length ? `${picked.length} selected` : 'All'}</span>
          {picked.length > 0 && <button className="m-link" onClick={() => setPicked([])}>Clear</button>}</div>
        <div className="chip-row">
          {subjects.data?.filter((s) => s.count > 0).map((s) => (
            <button key={s.slug} className={'chipbtn' + (picked.includes(s.slug) ? ' on' : '')} onClick={() => toggle(s.slug)}>
              {s.name} <small>{s.count.toLocaleString()}</small></button>
          ))}
        </div>
      </section>

      <section className="qs-sec">
        <div className="qs-head"><h3>Topics</h3>
          <span className="muted">{!picked.length ? 'Pick a subject to choose its topics' : topics.length ? `${topics.length} selected` : 'All topics'}</span>
          {topics.length > 0 && <button className="m-link" onClick={() => setTopics([])}>Clear</button>}</div>
        {picked.map((slug) => (
          <TopicChips key={slug} slug={slug} exam={exam} year={year} many={picked.length > 1} selected={topics} onToggle={toggleTopic} />
        ))}
      </section>

      <section className="qs-sec qs-settings">
        <div>
          <h3>Questions</h3>
          <div className="seg" role="group" aria-label="Number of questions">
            {SIZES.map((x) => <button key={x} className={size === x ? 'on' : ''} onClick={() => setSize(x)}>{x}</button>)}
          </div>
        </div>
        <div>
          <h3>Show</h3>
          <div className="seg" role="group" aria-label="Which questions">
            {SHOW.map(([v, l]) => <button key={v} className={status === v ? 'on' : ''} onClick={() => setStatus(v)}>{l}</button>)}
          </div>
        </div>
        <div>
          <h3>Order</h3>
          <div className="seg" role="group" aria-label="Order">
            <button className={shuffle ? 'on' : ''} onClick={() => setShuffle(true)}>Shuffled</button>
            <button className={!shuffle ? 'on' : ''} onClick={() => setShuffle(false)}>In order</button>
          </div>
        </div>
      </section>

      <div className="qs-bar">
        <span>{match == null ? <span className="muted">Counting…</span> : <><b>{match.toLocaleString()}</b> <span className="muted">questions match</span></>}</span>
        <button className="m-btn" disabled={match === 0} onClick={start}>Practise {n} question{n === 1 ? '' : 's'} →</button>
      </div>
    </div>
  );
}

/** one subject's topics as chips; counts follow the chosen exam and year */
function TopicChips({ slug, exam, year, many, selected, onToggle }: {
  slug: string; exam: string; year: string; many: boolean; selected: number[]; onToggle: (id: number) => void;
}) {
  const d = useAsync(() => api.subject(slug, { exam, year }), [slug, exam, year]);
  if (d.error) return <p className="err">{d.error}</p>;
  if (!d.data) return <Loading className="qs-hint" text="Loading topics…" />;
  const { subject, topics } = d.data;
  return (
    <div className="qs-topics">
      {many && <span className="qs-topic-sub">{subject.name}</span>}
      {topics.length === 0
        ? <p className="muted qs-hint">No {subject.name} questions for this exam and year.</p>
        : <div className="chip-row qs-scroll">
            {topics.map((t) => (
              <button key={t.id} className={'chipbtn' + (selected.includes(t.id) ? ' on' : '')} onClick={() => onToggle(t.id)}>
                {t.name} <small>{t.count.toLocaleString()}</small></button>
            ))}
          </div>}
    </div>
  );
}
