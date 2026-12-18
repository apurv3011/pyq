import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { Loading } from '../lib/Shimmer';

export default function StatsPage() {
  const s = useAsync(() => api.stats(), []);
  if (s.error) return <p className="err">{s.error}</p>;
  if (!s.data) return <Loading />;
  const d = s.data;
  const pct = (c: number, a: number) => (a ? Math.round((100 * c) / a) : 0);
  return (
    <>
      <h2 className="h2">Your progress</h2>
      <p className="muted">{d.attempted} questions attempted · {pct(d.correct, d.attempted)}% correct (latest attempt per question) · {d.bookmarks} bookmarked</p>
      {d.attempted === 0 && <p>Nothing yet — pick a subject and answer a few questions.</p>}
      <div className="bars">
        {d.bySubject.map((x) => (
          <div key={x.slug} className="bar-row">
            <Link to={`/s/${x.slug}`}>{x.name}</Link>
            <div className="bar"><div style={{ width: `${pct(x.correct, x.attempted)}%` }} /></div>
            <span className="muted">{pct(x.correct, x.attempted)}% of {x.attempted}</span>
          </div>
        ))}
      </div>
      {d.weakTopics.length > 0 && (
        <>
          <h3 className="h3">Weakest topics (revise these first)</h3>
          <div className="topics">
            {d.weakTopics.map((t) => (
              <Link key={t.topicId} className="topic" to={`/practice?subject=${t.subject}&topic=${t.topicId}&status=wrong`}>
                <span>{t.name}</span><span className="count">{t.accuracy}% · {t.attempted}</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </>
  );
}
