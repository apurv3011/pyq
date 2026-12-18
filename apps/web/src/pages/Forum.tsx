import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import type { ForumThread } from '../types';
import { useAsync } from '../lib/useAsync';
import { useAuth } from '../lib/auth';
import { EmojiButton, errText, isMod, parseTagInput } from '../lib/Forum';
import { ago } from '../lib/time';
import { Loading } from '../lib/Shimmer';

const SORTS = [['latest', 'Latest'], ['top', 'Top'], ['new', 'New']] as const;

/** what each category is for, in the Create menu, and its colour on cards */
export const CAT: Record<string, { name: string; icon: string; create: string; hint: string; tone: string }> = {
  doubts: { name: 'Doubts', icon: '❓', create: 'Ask a doubt', hint: 'Stuck on a concept or a question? Ask the community.', tone: 'c1' },
  strategy: { name: 'Strategy', icon: '🧭', create: 'Share strategy', hint: 'How you plan, revise and practise. Ask for advice.', tone: 'c2' },
  resources: { name: 'Resources', icon: '📚', create: 'Share a resource', hint: 'Books, notes and links that helped you.', tone: 'c3' },
  current: { name: 'Current Affairs', icon: '📰', create: 'Discuss current affairs', hint: 'News that matters for the exam.', tone: 'c4' },
  feedback: { name: 'Feedback', icon: '💬', create: 'Give feedback', hint: 'Ideas and problems with QuestionHour.', tone: 'c5' },
  question: { name: 'Question', icon: '📝', create: '', hint: '', tone: 'c6' },
};

export default function Forum() {
  const [sp, setSp] = useSearchParams();
  const { user } = useAuth();
  const category = sp.get('category') ?? '';
  const sort = sp.get('sort') ?? 'latest';
  const search = sp.get('q') ?? '';
  const tag = sp.get('tag') ?? '';
  const [draft, setDraft] = useState(search);
  const [composing, setComposing] = useState('');      // category being written in, '' when closed
  const [items, setItems] = useState<ForumThread[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const cats = useAsync(() => api.forum.categories(), []);
  const tags = useAsync(() => api.forum.tags(), []);
  const names = new Map(cats.data?.map((c) => [c.slug, c.name]));

  const params = (offset: number) => ({ ...(category && { category }), sort, ...(search && { q: search }), ...(tag && { tag }), offset: String(offset) });
  useEffect(() => {
    let live = true;
    setLoading(true); setErr('');
    api.forum.threads(params(0)).then((r) => { if (live) { setItems(r.items); setTotal(r.total); } }, (e) => live && setErr(errText(e))).finally(() => live && setLoading(false));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, sort, search, tag]);
  useEffect(() => setDraft(search), [search]);
  const more = async () => {
    const r = await api.forum.threads(params(items.length)).catch(() => null);
    if (r) setItems((cur) => [...cur, ...r.items]);
  };
  const setParam = (k: string, v: string) => { const p = new URLSearchParams(sp); if (v) p.set(k, v); else p.delete(k); setSp(p, { replace: true }); };

  return (
    <div className="f-page">
      <header className="f-top">
        <div>
          <h1>Forum</h1>
          <p className="muted">Ask doubts, share strategy, and discuss questions with other aspirants.</p>
        </div>
        <div className="f-head-act">
          {isMod(user?.role) && <Link className="m-btn ghost" to="/forum/mod">Moderation</Link>}
          <CreateMenu onPick={(c) => setComposing(c)} />
        </div>
      </header>

      {composing && <NewThread key={composing} initial={composing} names={names} onClose={() => setComposing('')} />}

      <form className="f-search" role="search" onSubmit={(e) => { e.preventDefault(); setParam('q', draft.trim()); }}>
        <span aria-hidden>⌕</span>
        <input type="search" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Search titles and #tags" aria-label="Search threads" />
      </form>

      <div className="f-chips" role="group" aria-label="Category">
        <button className={'f-chipbtn' + (!category ? ' on' : '')} onClick={() => setParam('category', '')}>All</button>
        {cats.data?.map((c) => (
          <button key={c.slug} className={'f-chipbtn' + (category === c.slug ? ' on' : '')} onClick={() => setParam('category', c.slug)}>
            {c.slug === 'question' ? 'Questions' : c.name}<small>{c.count}</small>
          </button>
        ))}
      </div>
      <div className="f-chips" role="group" aria-label="Sort and tags">
        {SORTS.map(([k, label]) => (
          <button key={k} className={'f-chipbtn outline' + (sort === k ? ' on' : '')} onClick={() => setParam('sort', k === 'latest' ? '' : k)}>{label}</button>
        ))}
        <span className="f-chip-sep" aria-hidden />
        {tag && <button className="f-chipbtn tag on" onClick={() => setParam('tag', '')} aria-label={`Remove tag ${tag}`}>#{tag} ✕</button>}
        {tags.data?.filter((t) => t.tag !== tag).slice(0, 12).map((t) => (
          <button key={t.tag} className="f-chipbtn tag" onClick={() => setParam('tag', t.tag)}>#{t.tag}<small>{t.count}</small></button>
        ))}
      </div>

      {err && <p className="err">{err}</p>}
      {loading && !items.length ? <Loading /> : !items.length ? (
        <div className="f-empty">
          <p>{search ? `No threads match “${search}”.` : tag ? `No threads tagged #${tag} yet.` : 'No threads here yet.'}</p>
          {!search && <button className="m-btn ghost" onClick={() => setComposing(category && category !== 'question' ? category : 'doubts')}>Start the first one</button>}
        </div>
      ) : (
        <ul className="f-cards">
          {items.map((t) => <li key={t.id}><ThreadCard t={t} label={t.questionId ? 'Question' : names.get(t.category) ?? t.category} onTag={(x) => setParam('tag', x)} /></li>)}
        </ul>
      )}
      {items.length < total && <button className="m-btn ghost f-more" onClick={more}>Show more</button>}
    </div>
  );
}

function ThreadCard({ t, label, onTag }: { t: ForumThread; label: string; onTag: (tag: string) => void }) {
  const nav = useNavigate();
  const replies = Math.max(0, t.postCount - 1);
  const open = () => nav(`/forum/t/${t.id}`);
  return (
    <article className={'f-card ' + (CAT[t.category]?.tone ?? '') + (t.hidden ? ' is-hidden' : '')} onClick={open}>
      <span className="f-stripe" aria-hidden />
      <div className="f-card-likes" title={`${t.score} ${t.score === 1 ? 'like' : 'likes'}`}><span aria-hidden>♥</span><b>{t.score}</b></div>
      <div className="f-card-main">
        <div className="f-badges">
          <span className="f-badge cat">{label}</span>
          {t.pinned && <span className="f-badge">📌 Pinned</span>}
          {t.locked && <span className="f-badge">🔒 Locked</span>}
          {t.hidden && <span className="f-badge bad">Hidden</span>}
        </div>
        <Link className="f-card-title" to={`/forum/t/${t.id}`} onClick={(e) => e.stopPropagation()}>{t.title}</Link>
        {t.excerpt && !t.questionId && <p className="f-card-ex muted">{t.excerpt}</p>}
        {t.tags.length > 0 && (
          <div className="f-tags">{t.tags.map((x) => <button key={x} className="f-hashtag" onClick={(e) => { e.stopPropagation(); onTag(x); }}>#{x}</button>)}</div>
        )}
        <div className="f-card-meta muted">
          <Link className="f-user" to={`/u/${t.author.username}`} onClick={(e) => e.stopPropagation()}>@{t.author.username}</Link>
          <span>💬 {replies} {replies === 1 ? 'reply' : 'replies'}</span>
          <span>{ago(t.lastPostAt)}</span>
        </div>
      </div>
    </article>
  );
}

/** "+ Create" button with a menu of post kinds */
function CreateMenu({ onPick }: { onPick: (category: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', off); document.addEventListener('keydown', off);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', off); };
  }, [open]);
  return (
    <div className="f-create" ref={ref}>
      <button className="m-btn f-create-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu">＋ Create</button>
      {open && (
        <div className="f-create-menu" role="menu">
          {Object.entries(CAT).filter(([, c]) => c.create).map(([slug, c]) => (
            <button key={slug} role="menuitem" onClick={() => { setOpen(false); onPick(slug); }}>
              <span className="f-create-ico" aria-hidden>{c.icon}</span>
              <span><b>{c.create}</b><small className="muted">{c.hint}</small></span>
            </button>
          ))}
          <p className="f-create-note muted">To discuss one question, use Discuss under its answer in Practice.</p>
        </div>
      )}
    </div>
  );
}

function NewThread({ initial, names, onClose }: { initial: string; names: Map<string, string>; onClose: () => void }) {
  const nav = useNavigate();
  const [f, setF] = useState({ category: initial, title: '', body: '', tags: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);
  const tagList = parseTagInput(f.tags);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { nav(`/forum/t/${(await api.forum.createThread({ ...f, tags: tagList })).id}`); } catch (x) { setErr(errText(x)); setBusy(false); }
  };
  const addEmoji = (em: string) => {
    const el = ta.current, a = el?.selectionStart ?? f.body.length, b = el?.selectionEnd ?? f.body.length;
    setF({ ...f, body: f.body.slice(0, a) + em + f.body.slice(b) });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + em.length, a + em.length); });
  };
  return (
    <form className="f-new m-panel" onSubmit={submit}>
      <div className="f-new-head">
        <h3>{CAT[f.category]?.icon} {CAT[f.category]?.create || 'New thread'}</h3>
        <button type="button" className="m-link" onClick={onClose}>Close</button>
      </div>
      <div className="f-new-row">
        <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} required aria-label="Category">
          {Object.keys(CAT).filter((c) => CAT[c].create).map((c) => <option key={c} value={c}>{names.get(c) ?? c}</option>)}
        </select>
        <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Title" maxLength={150} required aria-label="Title" autoFocus />
      </div>
      <textarea ref={ta} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder="What would you like to discuss? Mention people with @username. Links are fine." rows={6} maxLength={5000} required />
      <label className="f-tag-input">
        <span className="muted">Tags</span>
        <input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="polity, art-280, prelims" aria-label="Tags, up to 5" />
      </label>
      {tagList.length > 0 && <div className="f-tags">{tagList.map((t) => <span key={t} className="f-hashtag">#{t}</span>)}</div>}
      {err && <p className="err">{err}</p>}
      <div className="f-compose-bar">
        <EmojiButton onPick={addEmoji} />
        <span className="muted f-hint">Up to 5 tags, separated by commas or spaces.</span>
        <span className="f-grow" />
        <button className="m-btn" disabled={busy}>{busy ? 'Posting…' : 'Post'}</button>
      </div>
    </form>
  );
}
