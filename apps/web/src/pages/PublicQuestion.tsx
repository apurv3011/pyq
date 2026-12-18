import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { PublicLayout } from '../lib/PublicLayout';
import { OptionBody, Resolved, Stem } from '../lib/QView';
import { Sources } from '../lib/Sources';
import { Loading } from '../lib/Shimmer';

const LETTERS = 'ABCDE';

/** one previous-year question, open to everyone: answer it, see the explanation, then sign up for more */
export default function PublicQuestion() {
  const id = parseInt(useParams().id ?? '');
  const nav = useNavigate();
  const loc = useLocation();
  const d = useAsync(() => api.publicQuestion(id), [id]);
  const [picked, setPicked] = useState<number | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => { setPicked(null); setShown(false); window.scrollTo(0, 0); }, [id]);
  useEffect(() => {
    if (!d.data) return;
    const x = d.data.question;
    document.title = `${x.stem.length > 70 ? x.stem.slice(0, 69) + '…' : x.stem} | ${x.subjectName} PYQ`;
    if (loc.pathname !== d.data.path) nav(d.data.path, { replace: true });   // keep the address canonical
  }, [d.data, loc.pathname, nav]);

  if (!Number.isInteger(id) || d.error) {
    return <PublicLayout><main className="pq"><h1>Question not found</h1><p className="muted">It may have been removed. <Link to="/pyq">Browse all questions</Link></p></main></PublicLayout>;
  }
  if (!d.data) return <PublicLayout><main className="pq"><Loading /></main></PublicLayout>;
  const { question: q, related, prev, next, topicPath, subjectCount } = d.data;
  const right = new Set([q.answer, ...q.accepted].filter((x): x is number => x != null));
  const done = shown || picked != null;
  const choose = (i: number) => { if (!done) setPicked(i); };

  return (
    <PublicLayout>
      <main className="pq">
        <nav className="pq-crumbs" aria-label="Breadcrumb">
          <Link to="/pyq">PYQs</Link><span>›</span><Link to={`/pyq/${q.subject}`}>{q.subjectName}</Link>
          {topicPath && q.topic && <><span>›</span><Link to={topicPath}>{q.topic}</Link></>}
        </nav>
        <h1 className="pq-h1">{q.subjectName} previous-year question</h1>

        <div className="q-card">
          <Stem q={q} />
          <div className="options">
            {q.options.map((_, i) => {
              let cls = 'opt';
              if (done) cls += right.has(i) ? ' correct' : picked === i ? ' incorrect' : ' dim';
              return (
                <button key={i} type="button" className={cls} onClick={() => choose(i)} disabled={done} aria-pressed={picked === i}>
                  <span className="tag">{LETTERS[i]}</span>
                  <span className="otext"><OptionBody q={q} i={i} /></span>
                </button>
              );
            })}
          </div>
          {!done && <button className="btn" onClick={() => setShown(true)}>Show answer</button>}
          {done && (
            <div className="reveal">
              {picked != null && q.answer != null && <p className={right.has(picked) ? 'pq-verdict good' : 'pq-verdict bad'}>{right.has(picked) ? 'Correct!' : 'Not quite.'}</p>}
              {q.answer == null
                ? <p className="muted">The source paper gives no official answer for this question.</p>
                : <p className="ans">Answer: <b>{LETTERS[q.answer]}</b>{q.accepted.length > 0 && <> (also accepted: {q.accepted.map((i) => LETTERS[i]).join(', ')})</>}</p>}
              <Resolved q={q} />
              {q.explanation && <p className="expl">{q.explanation}</p>}
            </div>
          )}
          <Sources sources={q.sources} />
        </div>

        <div className="pq-cta">
          <div>
            <b>Practise {subjectCount.toLocaleString('en-IN')} {q.subjectName} questions like this</b>
            <span className="muted">Free account: track your score, save mistakes and revise them with Smart Quiz.</span>
          </div>
          <Link className="m-btn" to="/signup">Sign up free</Link>
        </div>

        <div className="pq-pn">
          {prev ? <Link to={prev.path} className="m-btn ghost">← Previous</Link> : <span />}
          {next && <Link to={next.path} className="m-btn ghost">Next question →</Link>}
        </div>

        {related.length > 0 && (
          <section className="pq-related">
            <h2>More {q.topic ?? q.subjectName} questions</h2>
            <ul>{related.map((r) => <li key={r.id}><Link to={r.path}>{r.stem}</Link></li>)}</ul>
            {topicPath && <Link className="m-link" to={topicPath}>See all {q.topic} questions</Link>}
          </section>
        )}
      </main>
    </PublicLayout>
  );
}
