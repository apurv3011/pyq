import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import type { Bucket } from '../types';
import { Loading } from '../lib/Shimmer';

const ORDER: Record<Bucket, number> = { weak: 0, average: 1, strong: 2, learning: 3, unseen: 4 };
const LABEL: Record<Bucket, string> = { strong: 'Strong', average: 'Average', weak: 'Weak', learning: 'Just started', unseen: 'Not started' };

export default function Heatmap() {
  const h = useAsync(() => api.heatmap(), []);
  if (h.error) return <p className="err">{h.error}</p>;
  if (!h.data) return <Loading />;
  const started = h.data.subjects.filter((s) => s.topics.length > 0);
  return (
    <>
      <p><Link to="/" className="back">← Practice</Link></p>
      <h2 className="h2">Memory Heatmap</h2>
      <p className="muted">Each tile is a topic, coloured by how you did on your latest attempt at each of its questions. A dashed edge means you haven't touched the topic in 3+ weeks — revise before it fades. Click a tile to quiz that topic.</p>
      <div className="legend">
        {(['strong', 'average', 'weak', 'learning'] as Bucket[]).map((b) => (
          <span key={b}><i className={'hc ' + b} />{LABEL[b]}{b === 'strong' ? ' ≥75%' : b === 'average' ? ' 50–74%' : b === 'weak' ? ' <50%' : ' <3 answered'}</span>
        ))}
      </div>
      {started.length === 0 && <p className="empty">No data yet. Take a quiz and your topics will light up here.</p>}
      {started.map((s) => (
        <section key={s.slug} className="hm-sub">
          <h3 className="h3">{s.name} <span className="muted">· {s.unseen} topic{s.unseen === 1 ? '' : 's'} not started</span></h3>
          <div className="hm-grid">
            {[...s.topics].sort((a, b) => ORDER[a.bucket] - ORDER[b.bucket] || b.attempted - a.attempted).map((t) => (
              <Link key={t.id} to={`/quiz/new?subject=${s.slug}&topic=${t.id}`} className={`hm-tile ${t.bucket}${t.stale ? ' stale' : ''}`}
                title={`${t.correct}/${t.attempted} correct on latest attempt · ${t.total} questions in topic${t.stale ? ' · not practised for 3+ weeks' : ''}`}>
                <span className="hm-name">{t.name}</span>
                <span className="hm-meta">{t.bucket === 'learning' ? <b>{t.attempted} answered</b> : <b>{t.accuracy}%</b>}<small>{t.bucket === 'learning' ? `of ${t.total}` : `${LABEL[t.bucket]} · ${t.attempted}/${t.total}`}{t.stale ? ' · fading' : ''}</small></span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
