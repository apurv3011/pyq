import { useEffect } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { PublicLayout } from '../lib/PublicLayout';
import { Loading } from '../lib/Shimmer';

const n = (x: number) => Number(x).toLocaleString('en-IN');

function Missing() {
  return <><h1>Not found</h1><p className="muted"><Link to="/pyq">Browse all subjects</Link></p></>;
}

function AllSubjects() {
  const d = useAsync(() => api.publicSubjects(), []);
  useEffect(() => { document.title = 'Previous-year questions by subject | UPPCS, BPSC & State PCS PYQs'; }, []);
  const total = d.data?.reduce((a, s) => a + Number(s.count), 0) ?? 0;
  return (
    <>
      <h1>Previous-year questions by subject</h1>
      {d.data ? <p className="muted">{`${n(total)} questions from UPPCS, BPSC and other State PCS exams, with answers.`}</p> : <Loading />}
      <div className="pb-grid">
        {d.data?.map((s) => (
          <Link key={s.slug} to={`/pyq/${s.slug}`} className="pb-card"><b>{s.name}</b><span className="muted">{n(s.count)} questions</span></Link>
        ))}
      </div>
    </>
  );
}

function OneSubject({ slug }: { slug: string }) {
  const d = useAsync(() => api.publicSubject(slug), [slug]);
  useEffect(() => { if (d.data) document.title = `${d.data.subject.name} previous-year questions (PYQs) by topic`; }, [d.data]);
  if (d.error) return <Missing />;
  if (!d.data) return <Loading />;
  const { subject: s, topics } = d.data;
  const groups = [...new Set(topics.map((t) => t.group))];
  return (
    <>
      <nav className="pq-crumbs"><Link to="/pyq">PYQs</Link><span>›</span><span>{s.name}</span></nav>
      <h1>{s.name} previous-year questions</h1>
      <p className="muted">{n(s.count)} questions in {topics.length} topics.</p>
      {groups.map((g) => (
        <section key={g} className="pb-group">
          {g && <h2>{g}</h2>}
          <div className="pb-grid">
            {topics.filter((t) => t.group === g).map((t) => (
              <Link key={t.id} to={t.path} className="pb-card"><b>{t.name}</b><span className="muted">{n(t.count)} questions</span></Link>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function OneTopic({ slug, id }: { slug: string; id: number }) {
  const [sp, setSp] = useSearchParams();
  const page = Math.max(1, parseInt(sp.get('page') ?? '1') || 1);
  const d = useAsync(() => api.publicTopic(slug, id, page), [slug, id, page]);
  useEffect(() => { if (d.data) document.title = `${d.data.topic.name} – ${d.data.subject.name} PYQs${page > 1 ? ` – page ${page}` : ''}`; window.scrollTo(0, 0); }, [d.data, page]);
  if (d.error) return <Missing />;
  if (!d.data) return <Loading />;
  const t = d.data;
  const go = (p: number) => setSp(p > 1 ? { page: String(p) } : {});
  return (
    <>
      <nav className="pq-crumbs"><Link to="/pyq">PYQs</Link><span>›</span><Link to={`/pyq/${t.subject.slug}`}>{t.subject.name}</Link><span>›</span><span>{t.topic.name}</span></nav>
      <h1>{t.topic.name} – {t.subject.name} previous-year questions</h1>
      <p className="muted">{n(t.total)} questions{t.pages > 1 ? ` · page ${page} of ${t.pages}` : ''}</p>
      <ol className="pb-qs" start={(page - 1) * 50 + 1}>
        {t.questions.map((x) => (
          <li key={x.id}><Link to={x.path}>{x.stem}</Link>{x.source && <span className="src">{x.source}</span>}</li>
        ))}
      </ol>
      {t.pages > 1 && (
        <div className="pq-pn">
          <button className="m-btn ghost" disabled={page <= 1} onClick={() => go(page - 1)}>← Previous</button>
          <button className="m-btn ghost" disabled={page >= t.pages} onClick={() => go(page + 1)}>Next →</button>
        </div>
      )}
      <div className="pq-cta">
        <div><b>Practise all {n(t.total)} {t.topic.name} questions</b><span className="muted">Free account: answer, track your score and revise your mistakes.</span></div>
        <Link className="m-btn" to="/signup">Sign up free</Link>
      </div>
    </>
  );
}

/** /pyq, /pyq/:subject and /pyq/:subject/:topic — browse the question bank without an account */
export default function PublicBrowse() {
  const { subject, topic } = useParams();
  const tid = topic ? parseInt(topic) : NaN;
  return (
    <PublicLayout>
      <main className="pq pb">
        {!subject ? <AllSubjects /> : !topic ? <OneSubject slug={subject} /> : Number.isInteger(tid) ? <OneTopic slug={subject} id={tid} /> : <Missing />}
      </main>
    </PublicLayout>
  );
}
