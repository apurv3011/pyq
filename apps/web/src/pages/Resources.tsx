import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { NCERT_URL, RESOURCES, type Book, type ResourceSubject } from '../lib/resources';
import '../resources.css';

const tint = (h: number) => ({ '--rh': String(h) }) as React.CSSProperties;

function Books({ items }: { items: Book[] }) {
  return (
    <ul className="rs-list">
      {items.map((b) => (
        <li key={b.title + b.by}>
          <span><b>{b.title}</b>{b.by && <span className="muted"> — {b.by}</span>}</span>
          {b.note && <small className="muted">{b.note}</small>}
        </li>
      ))}
    </ul>
  );
}

function Detail({ r, count }: { r: ResourceSubject; count?: number }) {
  return (
    <div className="rs-detail">
      <Link className="m-link" to="/resources">← All subjects</Link>
      <header className="rs-head" style={tint(r.hue)}>
        <span className="rs-emoji" aria-hidden="true">{r.emoji}</span>
        <div>
          <h1>{r.name}</h1>
          <p className="muted">{r.blurb}</p>
        </div>
        {r.practice && (
          <Link className="m-btn" to={`/s/${r.practice}`}>
            Practise PYQs{count ? <small>{count.toLocaleString()}</small> : null}
          </Link>
        )}
      </header>

      <div className="rs-cols">
        {r.ncert.length > 0 && (
          <section className="m-panel">
            <div className="h-panel-head"><h3>NCERT</h3><a className="m-link" href={NCERT_URL} target="_blank" rel="noreferrer">Free PDFs ↗</a></div>
            <Books items={r.ncert} />
          </section>
        )}
        {r.books.length > 0 && (
          <section className="m-panel">
            <div className="h-panel-head"><h3>Standard books</h3></div>
            <Books items={r.books} />
          </section>
        )}
        {r.slug === 'polity' && (
          <section className="m-panel">
            <div className="h-panel-head"><h3>Constitution</h3><Link className="m-link" to="/resources/constitution">Open ›</Link></div>
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>Read every Article by Part, with the key cases on each.</p>
          </section>
        )}
        {r.links.length > 0 && (
          <section className="m-panel">
            <div className="h-panel-head"><h3>Online sources</h3></div>
            <ul className="rs-list">
              {r.links.map((l) => (
                <li key={l.url}>
                  <a href={l.url} target="_blank" rel="noreferrer">{l.label} ↗</a>
                  {l.note && <small className="muted">{l.note}</small>}
                </li>
              ))}
            </ul>
          </section>
        )}
        {r.tips.length > 0 && (
          <section className="m-panel">
            <div className="h-panel-head"><h3>How to study it</h3></div>
            <ul className="rs-tips">{r.tips.map((t) => <li key={t}>{t}</li>)}</ul>
          </section>
        )}
      </div>
    </div>
  );
}

export default function Resources() {
  const { slug } = useParams();
  const subjects = useAsync(() => api.subjects(), []);
  const counts = new Map(subjects.data?.map((s) => [s.slug, s.count]) ?? []);
  if (slug) {
    const r = RESOURCES.find((x) => x.slug === slug);
    if (!r) return <p className="muted">No resources for that subject. <Link to="/resources">See all subjects</Link></p>;
    return <Detail r={r} count={r.practice ? counts.get(r.practice) : undefined} />;
  }
  return (
    <div className="rs">
      <h1 className="rs-title">Resources</h1>
      <p className="muted">Books, NCERTs and trusted sources for every subject. Pick a subject to see what to read.</p>
      <div className="rs-grid">
        <Link to="/resources/constitution" className="rs-tile" style={tint(38)}>
          <span className="rs-emoji" aria-hidden="true">📜</span>
          <span className="rs-name">Constitution</span>
          <small className="muted">Every Part and Article with its text, plus landmark Supreme Court cases on each.</small>
          <span className="rs-meta">All Articles · 12 Schedules · 245 cases</span>
        </Link>
        {RESOURCES.map((r) => (
          <Link key={r.slug} to={`/resources/${r.slug}`} className="rs-tile" style={tint(r.hue)}>
            <span className="rs-emoji" aria-hidden="true">{r.emoji}</span>
            <span className="rs-name">{r.name}</span>
            <small className="muted">{r.blurb}</small>
            <span className="rs-meta">
              {[r.ncert.length + r.books.length && `${r.ncert.length + r.books.length} books`, r.links.length && `${r.links.length} links`].filter(Boolean).join(' · ') || 'Tips & PYQs'}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
