import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { Review } from '../lib/Review';
import { withReplace } from '../lib/startQuiz';
import type { NotebookItem } from '../types';

const L = ['A', 'B', 'C', 'D', 'E'];
const PAGE = 20;

export default function Notebook() {
  const nav = useNavigate();
  const subjects = useAsync(() => api.subjects(), []);
  const [reason, setReason] = useState('');
  const [subject, setSubject] = useState('');
  const [items, setItems] = useState<NotebookItem[]>([]);
  const [total, setTotal] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const fetchPage = async (offset: number) => {
    const p: Record<string, string> = { limit: String(PAGE), offset: String(offset) };
    if (reason) p.reason = reason;
    if (subject) p.subject = subject;
    const r = await api.notebook(p);
    setTotal(r.total);
    setItems((cur) => (offset === 0 ? r.items : [...cur, ...r.items]));
  };
  useEffect(() => {
    setLoading(true); setOpen(null);
    fetchPage(0).catch((e) => setErr(e.message)).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reason, subject]);

  const smart = async () => {
    try { const r = await withReplace((replace) => api.smartQuiz(replace)); if (r) nav(`/quiz/${r.id}`); }
    catch (e) { setErr((e as Error).message); }
  };

  return (
    <>
      <p><Link to="/" className="back">← Practice</Link></p>
      <div className="nb-head">
        <div><h2 className="h2" style={{ margin: 0 }}>Personal Mistakes Notebook</h2>
          <p className="muted">Questions you got wrong or skipped. Answer one correctly and it leaves the notebook.</p></div>
        <div className="big-num"><b>{total}</b><small>to fix</small></div>
      </div>
      <div className="filters">
        <label>Show
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Wrong and skipped</option><option value="wrong">Wrong only</option><option value="skipped">Skipped only</option>
          </select>
        </label>
        <label>Subject
          <select value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">All subjects</option>
            {subjects.data?.filter((s) => s.count > 0).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
          </select>
        </label>
        <button className="btn light" disabled={total === 0} onClick={smart}>Revise with Smart Quiz</button>
      </div>
      {err && <p className="err">{err}</p>}
      {!loading && items.length === 0 && <p className="empty">Nothing to fix here. Questions you get wrong or skip land here automatically.</p>}
      <ul className="nb-list">
        {items.map((it) => {
          const q = it.question, isOpen = open === q.id;
          return (
            <li key={q.id} className={isOpen ? 'open' : ''}>
              <button className="nb-row" onClick={() => setOpen(isOpen ? null : q.id)} aria-expanded={isOpen}>
                <span className={'pill ' + (it.reason === 'wrong' ? 'bad' : '')}>{it.reason === 'wrong' ? 'Wrong' : 'Skipped'}</span>
                <span className="nb-stem">{q.stem}</span>
                <small>{q.topic ?? q.subject}</small>
                <small>{it.reason === 'wrong' && q.answer != null && it.yourAnswer != null ? `You ${L[it.yourAnswer]} · Ans ${L[q.answer]}` : q.answer != null ? `Ans ${L[q.answer]}` : ''}</small>
              </button>
              {isOpen && <div className="nb-body"><Review q={q} yourAnswer={it.yourAnswer} /></div>}
            </li>
          );
        })}
      </ul>
      {items.length < total && <button className="btn" onClick={() => fetchPage(items.length).catch((e) => setErr(e.message))}>Load more ({total - items.length} left)</button>}
    </>
  );
}
