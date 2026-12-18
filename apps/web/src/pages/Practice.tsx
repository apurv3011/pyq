import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import type { Question } from '../types';
import { OptionBody, Resolved, Stem } from '../lib/QView';
import { Sources } from '../lib/Sources';
import { ExamPicker, examFromParams, type ExamChoice } from '../lib/ExamPicker';
import { useAsync } from '../lib/useAsync';
import { QuestionDiscussion } from '../lib/Forum';
import PracticeSetup from './PracticeSetup';
import { Loading } from '../lib/Shimmer';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const PAGE = 50;
const FILTERS = ['id', 'subject', 'topic', 'kind', 'status', 'year', 'board', 'exam', 'stage', 'seed', 'search'];

/** /practice with no filters is the setup screen; with filters it is a session */
export default function Practice() {
  const [sp] = useSearchParams();
  const any = FILTERS.some((k) => sp.get(k)) || sp.get('count');
  return any ? <PracticeSession /> : <PracticeSetup />;
}

function PracticeSession() {
  const [sp, setSp] = useSearchParams();
  const filter = useMemo(() => {
    const f: Record<string, string> = {};
    for (const k of FILTERS) { const v = sp.get(k); if (v) f[k] = v; }
    return f;
  }, [sp]);
  const key = JSON.stringify(filter);
  // a set chosen on the setup screen: only the first `count` questions
  const count = Math.max(0, parseInt(sp.get('count') ?? '') || 0);
  // answer-dependent filters change while you practise, so they are loaded in one go instead of paged
  const paged = !filter.status || filter.status === 'bookmarked';

  const [items, setItems] = useState<Question[]>([]);
  const [total, setTotal] = useState(0);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [shown, setShown] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [marked, setMarked] = useState<Record<number, boolean>>({});
  const started = useRef(Date.now());
  // exam / stage can be changed right here; a single-question link (?id=) has nothing to filter
  const exams = useAsync(() => (filter.id ? Promise.resolve(null) : api.exams(filter.subject)), [filter.id, filter.subject]);
  const examValue = examFromParams(sp);
  const setExam = (v: ExamChoice) => {
    const p = new URLSearchParams(sp);
    if (v.exam) p.set('exam', v.exam); else p.delete('exam');
    if (v.exam && v.stage) p.set('stage', v.stage); else p.delete('stage');
    if (v.year) p.set('year', v.year); else p.delete('year');
    setSp(p, { replace: true });
  };
  const examBar = !filter.id && !count && (
    <div className="filters practice-exam"><ExamPicker exams={exams.data} value={examValue} onChange={setExam} subject={filter.subject} stages={false} /></div>
  );

  const load = useCallback(async (offset: number) => {
    const r = await api.questions({ ...filter, limit: String(paged ? PAGE : 100), offset: String(offset) });
    setTotal(r.total);
    setItems((cur) => (offset === 0 ? r.items : [...cur, ...r.items]));
  }, [filter, paged]);

  useEffect(() => {
    setItems([]); setIdx(0); setPicked({}); setShown({}); setErr(''); setLoading(true);
    load(0).catch((e) => setErr(e.message)).finally(() => setLoading(false));
  }, [key, load]);

  const cap = count ? Math.min(total, count) : total;
  useEffect(() => {
    if (paged && items.length && idx >= items.length - 5 && items.length < cap) load(items.length).catch(() => {});
  }, [idx, items.length, cap, paged, load]);

  const q = idx < cap ? items[idx] : undefined;
  useEffect(() => {
    started.current = Date.now();
    if (!q) return;
    setNote('');
    api.note(q.id).then((n) => setNote(n.body)).catch(() => {});
  }, [q?.id]);

  const last = Math.min(items.length, cap) - 1;
  // a correct pick briefly shows green, then moves on; a wrong pick stays to show the answer
  const advance = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancelAdvance = () => { clearTimeout(advance.current); advance.current = undefined; };
  useEffect(() => cancelAdvance, [idx, key]);
  const choose = useCallback((i: number) => {
    if (!q || shown[q.id] || i >= q.options.length) return;
    setPicked((p) => ({ ...p, [q.id]: i }));
    setShown((s) => ({ ...s, [q.id]: true }));
    if (q.answer != null) api.attempt(q.id, i, Date.now() - started.current).catch(() => {});
    const correct = q.answer === i || q.accepted.includes(i);
    if (correct && idx < last) {
      const from = idx;
      cancelAdvance();
      advance.current = setTimeout(() => setIdx((cur) => (cur === from ? cur + 1 : cur)), 800);
    }
  }, [q, shown, idx, last]);
  const reveal = useCallback(() => { if (q) setShown((s) => ({ ...s, [q.id]: true })); }, [q]);
  const go = useCallback((d: number) => setIdx((i) => Math.max(0, Math.min(last, i + d))), [last]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'TEXTAREA' || e.metaKey || e.ctrlKey) return;
      if (/^[1-5]$/.test(e.key)) choose(Number(e.key) - 1);
      else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); reveal(); }
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [choose, reveal, go]);

  if (err) return <p className="err">{err}</p>;
  if (loading) return <>{examBar}<Loading text="Loading questions…" /></>;
  if (!q) return <>{examBar}<p>No questions match these filters. <Link to={count ? '/practice' : '/subjects'}>{count ? 'Change your choices' : 'Back to subjects'}</Link></p></>;

  const isShown = !!shown[q.id];
  const accepted = new Set([...(q.answer != null ? [q.answer] : []), ...q.accepted]);
  const isMarked = marked[q.id] ?? q.bookmarked;
  // end of a set: score of what was answered
  const setDone = !!count && idx === last && isShown && items.length >= cap;
  const answeredIds = items.slice(0, cap).filter((x) => x.id in picked);
  const right = answeredIds.filter((x) => x.answer === picked[x.id] || x.accepted.includes(picked[x.id])).length;
  const again = () => { const p = new URLSearchParams(sp); p.set('seed', String(Date.now() % 100000)); setSp(p); };
  const toggleMark = () => { setMarked((m) => ({ ...m, [q.id]: !isMarked })); api.bookmark(q.id, !isMarked).catch(() => {}); };

  return (
    <>
      {examBar}
      {count > 0 && <div className="q-progress" aria-hidden><i style={{ width: `${(100 * (idx + (isShown ? 1 : 0))) / Math.max(1, cap)}%` }} /></div>}
      <div className="p-top">
        <Link to={count ? '/practice' : filter.id ? '/profile' : filter.subject && !filter.subject.includes(',') ? `/s/${filter.subject}` : filter.exam ? '/subjects' : '/'} className="back">{count ? '← Change' : '← Back'}</Link>
        <span className="muted">{idx + 1} / {cap.toLocaleString()}{q.topic ? ` · ${q.topic}` : ''}</span>
        <button className={'btn small' + (isMarked ? ' on' : '')} onClick={toggleMark}>{isMarked ? '★ Bookmarked' : '☆ Bookmark'}</button>
      </div>
      <div className="q-card">
        <Stem q={q} />
        <div className="options">
          {q.options.map((o, i) => {
            let cls = 'opt';
            if (isShown) cls += accepted.has(i) ? ' correct' : picked[q.id] === i ? ' incorrect' : ' dim';
            return (
              <div key={i} className={cls} onClick={() => choose(i)} role="button" tabIndex={0}>
                <span className="tag">{LETTERS[i]}</span>
                <span className="otext"><OptionBody q={q} i={i} /></span>
              </div>
            );
          })}
        </div>
        {!isShown && <button className="btn" onClick={reveal}>Show answer</button>}
        {isShown && (
          <div className="reveal">
            {q.answer == null
              ? <p className="muted">The source paper gives no official answer for this question.</p>
              : <p className="ans">Answer: <b>{LETTERS[q.answer]}</b>{q.accepted.length > 0 && <> (also accepted: {q.accepted.map((i) => LETTERS[i]).join(', ')})</>}</p>}
            <Resolved q={q} />
            {q.explanation && <p className="expl">{q.explanation}</p>}
            {q.notes.length > 0 && <ul className="muted">{q.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
            {q.quality === 'needs_review' && <p className="q-bad">⚠ Different source papers disagree on the answer to this question.</p>}
            <QuestionDiscussion key={q.id} qid={q.id} />
          </div>
        )}
        <Sources sources={q.sources} />
        <textarea className="note" placeholder="Your note for this question…" value={note} maxLength={5000}
          onChange={(e) => setNote(e.target.value)} onBlur={() => api.saveNote(q.id, note).catch(() => {})} />
      </div>
      <div className="p-nav">
        <button className="btn" disabled={idx === 0} onClick={() => go(-1)}>← Previous</button>
        <button className="btn primary" disabled={idx >= last} onClick={() => go(1)}>Next →</button>
      </div>
      {setDone && (
        <div className="set-done">
          <div><b>Set complete</b><span className="muted">{right} of {answeredIds.length} answered correctly{answeredIds.length < cap ? ` · ${cap - answeredIds.length} not answered` : ''}</span></div>
          <button className="m-btn ghost" onClick={again}>New questions, same choices</button>
          <Link className="m-btn" to="/practice">New practice</Link>
        </div>
      )}
      <p className="muted center">Keys: 1–4 answer · space show answer · ← → move</p>
    </>
  );
}
