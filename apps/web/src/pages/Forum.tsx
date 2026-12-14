import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import type { ForumThread } from '../types';
import { useAsync } from '../lib/useAsync';
import { useAuth } from '../lib/auth';
import { Avatar, errText, isMod } from '../lib/Forum';
import { ago } from '../lib/time';

const SORTS = [['latest', 'Latest'], ['top', 'Top'], ['new', 'New']] as const;

export default function Forum() {
  const [sp, setSp] = useSearchParams();
  const { user } = useAuth();
  const category = sp.get('category') ?? '';
  const sort = sp.get('sort') ?? 'latest';
  const search = sp.get('q') ?? '';
  const [draft, setDraft] = useState(search);
  const [composing, setComposing] = useState(false);
  const [items, setItems] = useState<ForumThread[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const cats = useAsync(() => api.forum.categories(), []);
  const names = new Map(cats.data?.map((c) => [c.slug, c.name]));

  const params = (offset: number) => ({ ...(category && { category }), sort, ...(search && { q: search }), offset: String(offset) });
  useEffect(() => {
    let live = true;
    setLoading(true); setErr('');
    api.forum.threads(params(0)).then((r) => { if (live) { setItems(r.items); setTotal(r.total); } }, (e) => live && setErr(errText(e))).finally(() => live && setLoading(false));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, sort, search]);
  const more = async () => {
    const r = await api.forum.threads(params(items.length)).catch(() => null);
    if (r) setItems((cur) => [...cur, ...r.items]);
  };
  const setParam = (k: string, v: string) => { const p = new URLSearchParams(sp); if (v) p.set(k, v); else p.delete(k); setSp(p, { replace: true }); };

  return (
    <div className="f-page">
      <header className="m-head">
        <div>
          <h1>Forum</h1>
          <p className="muted">Ask doubts, share strategy, and discuss questions with other aspirants.</p>
        </div>
        <div className="f-head-act">
          {isMod(user?.role) && <Link className="m-btn ghost" to="/forum/mod">Moderation</Link>}
          <button className="m-btn" onClick={() => setComposing((c) => !c)}>{composing ? 'Close' : 'New thread'}</button>
        </div>
      </header>

      {composing && <NewThread categories={cats.data?.filter((c) => c.slug !== 'question') ?? []} initial={category !== 'question' ? category : ''} />}

      <div className="f-bar">
        <div className="seg f-cats">
          <button className={!category ? 'on' : ''} onClick={() => setParam('category', '')}>All</button>
          {cats.data?.map((c) => (
            <button key={c.slug} className={category === c.slug ? 'on' : ''} onClick={() => setParam('category', c.slug)}>
              {c.slug === 'question' ? 'Questions' : c.name}<small>{c.count}</small>
            </button>
          ))}
        </div>
        <div className="f-bar-right">
          <form onSubmit={(e) => { e.preventDefault(); setParam('q', draft.trim()); }}>
            <input type="search" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Search titles" aria-label="Search threads" />
          </form>
          <div className="seg">
            {SORTS.map(([k, label]) => <button key={k} className={sort === k ? 'on' : ''} onClick={() => setParam('sort', k === 'latest' ? '' : k)}>{label}</button>)}
          </div>
        </div>
      </div>

      {err && <p className="err">{err}</p>}
      {loading && !items.length ? <p className="muted">Loading…</p> : !items.length ? (
        <div className="f-empty">
          <p>{search ? `No threads match “${search}”.` : 'No threads here yet.'}</p>
          {!search && <button className="m-btn ghost" onClick={() => setComposing(true)}>Start the first one</button>}
        </div>
      ) : (
        <ul className="f-list">
          {items.map((t) => (
            <li key={t.id}>
              <Link to={`/forum/t/${t.id}`} className={'f-row' + (t.hidden ? ' is-hidden' : '')}>
                <Avatar a={t.author} size={36} />
                <div className="f-row-main">
                  <span className="f-row-title">
                    {t.pinned && <span className="f-tag">Pinned</span>}
                    {t.locked && <span className="f-tag">Locked</span>}
                    {t.hidden && <span className="f-tag bad">Hidden</span>}
                    {t.title}
                  </span>
                  {t.excerpt && !t.questionId && <span className="f-row-ex muted">{t.excerpt}</span>}
                  <span className="f-row-meta muted">
                    <span className="f-chip">{t.questionId ? 'Question' : names.get(t.category) ?? t.category}</span>
                    @{t.author.username} · active {ago(t.lastPostAt)}
                  </span>
                </div>
                <div className="f-row-stats">
                  <span><b>{t.postCount}</b><small className="muted">{t.postCount === 1 ? 'post' : 'posts'}</small></span>
                  <span><b>{t.score}</b><small className="muted">votes</small></span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {items.length < total && <button className="m-btn ghost f-more" onClick={more}>Show more</button>}
    </div>
  );
}

function NewThread({ categories, initial }: { categories: { slug: string; name: string }[]; initial: string }) {
  const nav = useNavigate();
  const [f, setF] = useState({ category: initial, title: '', body: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { nav(`/forum/t/${(await api.forum.createThread(f)).id}`); } catch (x) { setErr(errText(x)); setBusy(false); }
  };
  return (
    <form className="f-new m-panel" onSubmit={submit}>
      <h3>New thread</h3>
      <div className="f-new-row">
        <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} required aria-label="Category">
          <option value="" disabled>Category…</option>
          {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
        <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Title" maxLength={150} required aria-label="Title" />
      </div>
      <textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder="What would you like to discuss? Links are fine." rows={6} maxLength={5000} required />
      <p className="muted f-hint">To discuss a single question, use the Discuss link under its answer in Practice.</p>
      {err && <p className="err">{err}</p>}
      <div className="f-compose-bar"><span className="f-grow" /><button className="m-btn" disabled={busy}>{busy ? 'Posting…' : 'Post thread'}</button></div>
    </form>
  );
}
