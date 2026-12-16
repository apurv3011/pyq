import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import data from '../data/constitution.json';
import { CASES, type CaseRow } from '../data/constitutionCases';
import '../constitution.css';

interface Article { id: string; title: string; text: string; part: string; status?: 'omitted' | 'summary' | 'struck'; note?: string }
interface Part { id: string; name: string; sub: string | null; articles: string[] }

const PARTS = data.parts as Part[];
const ARTICLES = data.articles as Article[];
const BY_ID = new Map(ARTICLES.map((a) => [a.id, a]));
const PART_BY_ID = new Map(PARTS.map((p) => [p.id, p]));
const BASE = '/resources/constitution';

/** cases per article, oldest first so the development of the law reads in order */
const CASES_BY_ARTICLE = (() => {
  const m = new Map<string, CaseRow[]>();
  for (const c of CASES) for (const a of c[3].split(',')) { if (!m.has(a)) m.set(a, []); m.get(a)!.push(c); }
  for (const list of m.values()) list.sort((x, y) => x[1] - y[1]);
  return m;
})();

const SCHEDULES: [string, string, string][] = [
  ['First', 'States and Union Territories', 'Names of the States and Union Territories and their territories.'],
  ['Second', 'Salaries and allowances', 'Pay and allowances of the President, Governors, Speakers and Chairmen, judges of the Supreme Court and High Courts, and the Comptroller and Auditor-General.'],
  ['Third', 'Forms of oaths and affirmations', 'Oaths for Union and State ministers, candidates and members of legislatures, judges and the CAG.'],
  ['Fourth', 'Seats in the Rajya Sabha', 'How many Rajya Sabha seats each State and Union Territory gets.'],
  ['Fifth', 'Scheduled Areas and Tribes', 'Administration and control of Scheduled Areas and Scheduled Tribes, including Tribes Advisory Councils (all States except Assam, Meghalaya, Tripura and Mizoram).'],
  ['Sixth', 'Tribal areas of the North-East', 'Autonomous district and regional councils for tribal areas in Assam, Meghalaya, Tripura and Mizoram.'],
  ['Seventh', 'Union, State and Concurrent Lists', 'Divides law-making powers between Parliament and the State legislatures (Article 246).'],
  ['Eighth', 'Languages', 'The 22 languages recognised by the Constitution (Articles 344 and 351).'],
  ['Ninth', 'Validation of certain laws', 'Laws, mostly on land reform, shielded from challenge under Article 31B; added by the First Amendment (1951). Laws added after 24 April 1973 can be tested against the basic structure (I.R. Coelho, 2007).'],
  ['Tenth', 'Anti-defection', 'Disqualification of legislators for defection; added by the 52nd Amendment (1985).'],
  ['Eleventh', 'Powers of Panchayats', '29 subjects for Panchayats (Article 243G); added by the 73rd Amendment (1992).'],
  ['Twelfth', 'Powers of Municipalities', '18 subjects for Municipalities (Article 243W); added by the 74th Amendment (1992).'],
];

const label = (id: string) => (id === 'Preamble' ? 'Preamble' : `Article ${id}`);
const range = (p: Part) => {
  if (p.id === 'P') return p.sub ?? '';
  const ids = p.articles;
  return ids.length === 1 ? `Article ${ids[0]}` : `Articles ${ids[0]}–${ids[ids.length - 1]}`;
};
const partName = (p: Part) => (p.id === 'P' ? 'Preamble' : `Part ${p.id}`);

function Badge({ p }: { p: Part }) {
  return <span className={`co-badge co-h${PARTS.indexOf(p) % 3}`}>{p.id === 'P' ? '§' : p.id}</span>;
}

function Crumbs({ items }: { items: [string, string?][] }) {
  return (
    <nav className="co-crumbs" aria-label="Breadcrumb">
      {items.map(([t, to], i) => (
        <span key={t}>{i > 0 && <span aria-hidden="true"> › </span>}{to ? <Link to={to}>{t}</Link> : <span>{t}</span>}</span>
      ))}
    </nav>
  );
}

function Search({ q }: { q: string }) {
  const s = q.trim().toLowerCase();
  const res = useMemo(() => {
    if (!s) return { arts: [], cases: [] };
    const num = s.replace(/^(art(icle)?\.?\s*)/, '').toUpperCase();
    const arts = ARTICLES.filter((a) => a.id.toUpperCase() === num || a.title.toLowerCase().includes(s)).slice(0, 30);
    const cases = CASES.filter((c) => c[0].toLowerCase().includes(s)).slice(0, 20);
    return { arts, cases };
  }, [s]);
  if (!s) return null;
  return (
    <section className="co-card co-results">
      {res.arts.length === 0 && res.cases.length === 0 && <p className="muted">Nothing matches “{q}”. Try an article number like 21A or a word like “Governor”.</p>}
      {res.arts.map((a) => (
        <Link key={a.id} to={`${BASE}/article/${a.id}`} className="co-row">
          <span className="co-num">{a.id === 'Preamble' ? '§' : a.id}</span>
          <span className="co-row-main"><b>{a.title}</b><small className="muted">{partName(PART_BY_ID.get(a.part)!)}</small></span>
          <span className="co-chev" aria-hidden="true">›</span>
        </Link>
      ))}
      {res.cases.map((c) => {
        const first = c[3].split(',')[0];
        return (
          <Link key={c[0]} to={`${BASE}/article/${first}#cases`} className="co-row">
            <span className="co-num co-num-case" aria-hidden="true">⚖</span>
            <span className="co-row-main"><b>{c[0]}</b><small className="muted">{c[1]} · {c[3].split(',').map(label).join(', ')}</small></span>
            <span className="co-chev" aria-hidden="true">›</span>
          </Link>
        );
      })}
    </section>
  );
}

function Home() {
  const [q, setQ] = useState('');
  return (
    <>
      <Crumbs items={[['Resources', '/resources'], ['Constitution']]} />
      <header className="co-top">
        <div>
          <h1>Constitution of India</h1>
          <p className="muted">The Preamble, every Part and its {ARTICLES.length - 1} Articles, the 12 Schedules and {CASES.length} landmark cases.</p>
        </div>
        <input className="co-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search: 21, Governor, Kesavananda" aria-label="Search articles and cases" />
      </header>
      <Search q={q} />
      {!q.trim() && (
        <>
          <div className="co-card co-parts">
            {PARTS.map((p) => (
              <Link key={p.id} to={p.id === 'P' ? `${BASE}/article/Preamble` : `${BASE}/part/${p.id}`} className="co-row">
                <Badge p={p} />
                <span className="co-row-main"><b>{p.id === 'P' ? 'Preamble' : p.name}</b><small className="muted">{range(p)}</small></span>
                <span className="co-chev" aria-hidden="true">›</span>
              </Link>
            ))}
            <Link to={`${BASE}/schedules`} className="co-row">
              <span className="co-badge co-h1">S</span>
              <span className="co-row-main"><b>Schedules</b><small className="muted">First to Twelfth</small></span>
              <span className="co-chev" aria-hidden="true">›</span>
            </Link>
          </div>
          <p className="co-foot muted">{data.source} Case notes are written by QuestionHour for revision; read the judgment for exact holdings.</p>
        </>
      )}
    </>
  );
}

function PartPage({ id }: { id: string }) {
  const p = PART_BY_ID.get(id);
  if (!p) return <p className="muted">No such Part. <Link to={BASE}>All Parts</Link></p>;
  return (
    <>
      <Crumbs items={[['Resources', '/resources'], ['Constitution', BASE], [partName(p)]]} />
      <header className="co-top"><div><h1><Badge p={p} /> {p.name}</h1><p className="muted">{range(p)}</p></div></header>
      <div className="co-card co-list">
        {p.articles.map((aid) => {
          const a = BY_ID.get(aid)!;
          const n = CASES_BY_ARTICLE.get(aid)?.length ?? 0;
          return (
            <Link key={aid} to={`${BASE}/article/${aid}`} className={`co-row${a.status === 'omitted' ? ' co-omitted' : ''}`}>
              <span className="co-num">{aid}</span>
              <span className="co-row-main"><b>{a.title}</b>{a.status === 'omitted' && <small className="muted">Omitted</small>}{a.status === 'struck' && <small className="muted">Struck down</small>}</span>
              {n > 0 && <span className="co-pill">{n} case{n > 1 ? 's' : ''}</span>}
              <span className="co-chev" aria-hidden="true">›</span>
            </Link>
          );
        })}
      </div>
    </>
  );
}

function ArticlePage({ id }: { id: string }) {
  const a = BY_ID.get(id);
  if (!a) return <p className="muted">No such article. <Link to={BASE}>All Parts</Link></p>;
  const p = PART_BY_ID.get(a.part)!;
  const i = ARTICLES.indexOf(a);
  const prev = ARTICLES[i - 1], next = ARTICLES[i + 1];
  const cases = CASES_BY_ARTICLE.get(id) ?? [];
  return (
    <>
      <Crumbs items={[['Resources', '/resources'], ['Constitution', BASE], ...(p.id === 'P' ? [] : [[partName(p), `${BASE}/part/${p.id}`] as [string, string]]), [label(id)]]} />
      <article className="co-card co-article">
        <p className="co-kicker">{p.id === 'P' ? 'Preamble' : `${partName(p)} · ${p.name}`}</p>
        <h1>{id === 'Preamble' ? 'Preamble' : <><span className="co-art-no">Article {id}</span> {a.title}</>}</h1>
        {a.status === 'summary' || a.status === 'struck'
          ? <div className="co-summary"><small>Summary in plain words (official text not included)</small><p>{a.text}</p></div>
          : <div className={`co-text${a.status === 'omitted' ? ' muted' : ''}`}>{a.text.split('\n').map((l, k) => <p key={k} className={/^\([a-z]+\)|^\([ivx]+\)/.test(l) ? 'co-sub' : undefined}>{l}</p>)}</div>}
        {a.note && <p className="co-note"><b>Note.</b> {a.note}</p>}
      </article>

      <section className="co-cases" id="cases">
        <h2>Key cases {cases.length > 0 && <small className="muted">{cases.length}</small>}</h2>
        {cases.length === 0 && <p className="muted">No landmark case noted for this article yet.</p>}
        {cases.map((c) => {
          const others = c[3].split(',').filter((x) => x !== id);
          return (
            <div key={c[0]} className="co-card co-case">
              <div className="co-case-head"><b>{c[0]}</b><span className="muted">{c[1]}{c[2] ? ` · ${c[2]} judges` : ''}</span></div>
              <p>{c[4]}</p>
              {others.length > 0 && (
                <div className="co-also">Also on: {others.map((x) => <Link key={x} to={`${BASE}/article/${x}`}>{x === 'Preamble' ? 'Preamble' : `Art ${x}`}</Link>)}</div>
              )}
            </div>
          );
        })}
      </section>

      <nav className="co-pager">
        {prev ? <Link className="m-btn" to={`${BASE}/article/${prev.id}`}>‹ {label(prev.id)}</Link> : <span />}
        {next && <Link className="m-btn" to={`${BASE}/article/${next.id}`}>{label(next.id)} ›</Link>}
      </nav>
    </>
  );
}

function SchedulesPage() {
  return (
    <>
      <Crumbs items={[['Resources', '/resources'], ['Constitution', BASE], ['Schedules']]} />
      <header className="co-top"><div><h1>Schedules</h1><p className="muted">The twelve Schedules, in brief.</p></div></header>
      <div className="co-card co-list">
        {SCHEDULES.map(([n, t, d], k) => (
          <div key={n} className="co-row co-static">
            <span className="co-num">{k + 1}</span>
            <span className="co-row-main"><b>{n} Schedule · {t}</b><small className="muted">{d}</small></span>
          </div>
        ))}
      </div>
    </>
  );
}

export default function Constitution() {
  const { view, id } = useParams();
  const { pathname, hash } = useLocation();
  // new article: start at the top, or at the cases when a search result asked for them
  useEffect(() => {
    const el = hash && document.getElementById(hash.slice(1));
    if (el) el.scrollIntoView(); else window.scrollTo(0, 0);
  }, [pathname, hash]);
  let body;
  if (view === 'part' && id) body = <PartPage id={id} />;
  else if (view === 'article' && id) body = <ArticlePage id={id} />;
  else if (view === 'schedules') body = <SchedulesPage />;
  else if (view) body = <Navigate to={BASE} replace />;
  else body = <Home />;
  return <div className="co">{body}</div>;
}
