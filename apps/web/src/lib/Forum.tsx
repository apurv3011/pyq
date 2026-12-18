import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api';
import type { ForumAuthor, ForumPost, ForumReaction, Role } from '../types';
import { ago } from './time';
import { avatarSrc } from './avatar';
import { useAsync } from './useAsync';
import { Loading } from './Shimmer';

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
export const errText = (e: unknown) => (e instanceof ApiError ? e.friendly : String((e as Error)?.message ?? e));
export const isMod = (r?: Role) => r === 'moderator' || r === 'admin';

/** profile picture, or initials when there is none or it fails to load */
export function Avatar({ a, size = 32 }: { a: Pick<ForumAuthor, 'name' | 'username' | 'avatarUrl'> | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) };
  if (a?.avatarUrl && !broken) return <img className="f-av" style={style} src={avatarSrc(a.avatarUrl)} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
  return <span className="f-av ph" style={style} aria-hidden>{a ? initials(a.name || a.username) : '–'}</span>;
}

/** same rules as the server: '#Polity, art 280' -> ['polity', 'art', '280'] */
export function parseTagInput(raw: string) {
  const out: string[] = [];
  for (const w of raw.toLowerCase().split(/[\s,]+/)) {
    const t = w.replace(/^#+/, '').replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '').slice(0, 24);
    if (t.length >= 2 && !out.includes(t)) out.push(t);
    if (out.length === 5) break;
  }
  return out;
}

export const REACTIONS = ['👍', '❤️', '😂', '😮', '🙏', '🔥'];
const EMOJI = '😀 😂 🙂 😊 😍 🤔 😮 😅 😢 😡 🙏 👍 👎 👏 🙌 💪 👀 🤝 ✅ ❌ ⭐ 🔥 💯 🎯 📚 📖 📝 ✍️ 💡 🧠 ⏰ 📅 🏆 🎉 ❤️ 💙 🇮🇳 🗺️ ⚖️ 🌱'.split(' ');

/** "@username" that opens that person's profile */
export function UserLink({ a, at = true }: { a: ForumAuthor | null; at?: boolean }) {
  if (!a) return <b>deleted</b>;
  return <Link className="f-user" to={`/u/${a.username}`} onClick={(e) => e.stopPropagation()}>{at ? '@' : ''}{a.username}</Link>;
}

export function Who({ a, at, edited }: { a: ForumAuthor | null; at: string; edited?: string | null }) {
  return (
    <span className="f-who">
      {a ? <Link className="f-name" to={`/u/${a.username}`}>{a.name || a.username}</Link> : <b>deleted</b>}
      {a && <UserLink a={a} />}
      {a && a.role !== 'user' && <span className={'f-role ' + a.role}>{a.role === 'admin' ? 'Admin' : 'Mod'}</span>}
      <span className="muted">· {ago(at)}{edited ? ' · edited' : ''}</span>
    </span>
  );
}

const TOKENS = /(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])|(^|[^\w@])@([A-Za-z0-9_]{3,30})|(^|[^\w#&])#([a-z0-9][a-z0-9-]{1,23})/gi;
/** one line of plain text with clickable links, @mentions and #tags; never HTML */
function Rich({ line }: { line: string }) {
  const out: React.ReactNode[] = [];
  let last = 0, k = 0;
  for (const m of line.matchAll(TOKENS)) {
    const i = m.index ?? 0;
    const lead = m[2] ?? m[4] ?? '';
    out.push(line.slice(last, i) + lead);
    if (m[1]) out.push(<a key={k++} href={m[1]} target="_blank" rel="noopener noreferrer nofollow ugc">{m[1]}</a>);
    else if (m[3]) out.push(<Link key={k++} className="f-mention" to={`/u/${m[3]}`}>@{m[3]}</Link>);
    else out.push(<Link key={k++} className="f-hashtag" to={`/forum?tag=${m[5].toLowerCase()}`}>#{m[5]}</Link>);
    last = i + m[0].length;
  }
  out.push(line.slice(last));
  return <>{out}</>;
}

/** plain text with paragraphs, line breaks, links, @mentions and #tags; never HTML */
export function PostBody({ text, className = 'f-body' }: { text: string; className?: string }) {
  return (
    <div className={className}>
      {text.split(/\n{2,}/).map((para, i) => (
        <p key={i}>{para.split('\n').map((line, j) => <Fragment key={j}>{j > 0 && <br />}<Rich line={line} /></Fragment>)}</p>
      ))}
    </div>
  );
}

/** a smiley button that opens a grid of emoji; picking one calls onPick */
export function EmojiButton({ onPick, list = EMOJI, label = 'Add emoji', icon = '🙂' }: { onPick: (e: string) => void; list?: string[]; label?: string; icon?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', off); document.addEventListener('keydown', off);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', off); };
  }, [open]);
  return (
    <span className="f-emoji" ref={ref}>
      <button type="button" className="f-emoji-btn" aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen((o) => !o)}>{icon}</button>
      {open && (
        <span className={'f-emoji-pop' + (list.length <= 8 ? ' small' : '')} role="listbox" aria-label={label}>
          {list.map((e) => <button type="button" key={e} role="option" aria-selected={false} onClick={() => { onPick(e); setOpen(false); }}>{e}</button>)}
        </span>
      )}
    </span>
  );
}

/** puts text at the cursor of a textarea or input and keeps the cursor after it */
function insertAt(el: HTMLTextAreaElement | HTMLInputElement | null, value: string, add: string, set: (v: string) => void) {
  const a = el?.selectionStart ?? value.length, b = el?.selectionEnd ?? value.length;
  set(value.slice(0, a) + add + value.slice(b));
  requestAnimationFrame(() => { if (el) { el.focus(); el.setSelectionRange(a + add.length, a + add.length); } });
}

export function Composer({ onSubmit, placeholder, cta = 'Post', dispute = false, autoFocus = false, initial = '', onCancel, rows = 3 }: {
  onSubmit: (body: string, dispute: boolean) => Promise<void>; placeholder: string; cta?: string;
  dispute?: boolean; autoFocus?: boolean; initial?: string; onCancel?: () => void; rows?: number;
}) {
  const [body, setBody] = useState(initial);
  const [isDispute, setDispute] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (body.trim().length < 2 || busy) return;
    setBusy(true); setErr('');
    try { await onSubmit(body.trim(), isDispute); setBody(''); setDispute(false); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  };
  return (
    <form className="f-compose" onSubmit={send}>
      <textarea ref={ta} value={body} onChange={(e) => setBody(e.target.value)} placeholder={placeholder} maxLength={5000} rows={rows} autoFocus={autoFocus}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(e); }} />
      {err && <p className="err">{err}</p>}
      <div className="f-compose-bar">
        <EmojiButton onPick={(em) => insertAt(ta.current, body, em, setBody)} />
        {dispute && (
          <label className="f-check"><input type="checkbox" checked={isDispute} onChange={(e) => setDispute(e.target.checked)} /> The official answer looks wrong</label>
        )}
        <span className="f-grow" />
        {onCancel && <button type="button" className="m-link" onClick={onCancel}>Cancel</button>}
        <button className="m-btn" disabled={busy || body.trim().length < 2}>{busy ? 'Posting…' : cta}</button>
      </div>
    </form>
  );
}

/** the emoji reactions under a post: tap one to add or take back yours */
function Reactions({ p, disabled }: { p: ForumPost; disabled: boolean }) {
  const [list, setList] = useState<ForumReaction[]>(p.reactions ?? []);
  const [err, setErr] = useState('');
  const toggle = async (emoji: string) => {
    const on = !list.find((r) => r.emoji === emoji)?.mine;
    setErr('');
    try { setList((await api.forum.react(p.id, emoji, on)).reactions); } catch (x) { setErr(errText(x)); }
  };
  return (
    <div className="f-reacts">
      {list.map((r) => (
        <button key={r.emoji} className={'f-react' + (r.mine ? ' on' : '')} onClick={() => toggle(r.emoji)} disabled={disabled}
          title={r.mine ? 'Take back your reaction' : 'React'}>{r.emoji} <b>{r.count}</b></button>
      ))}
      {!disabled && <EmojiButton list={REACTIONS} onPick={toggle} label="Add a reaction" icon="☺+" />}
      {err && <span className="err">{err}</span>}
    </div>
  );
}

/** short comments under a post */
function Comments({ p, open, canWrite, mod, onChange }: { p: ForumPost; open: boolean; canWrite: boolean; mod: boolean; onChange: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const inp = useRef<HTMLInputElement>(null);
  const list = p.comments ?? [];
  if (!list.length && !open) return null;
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setErr('');
    try { await api.forum.comment(p.id, text.trim()); setText(''); onChange(); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  };
  return (
    <div className="f-comments">
      {list.map((c) => (
        <div key={c.id} className="f-comment">
          <Avatar a={c.author} size={24} />
          <div className="f-comment-main">
            <span className="f-comment-head"><UserLink a={c.author} /> <span className="muted">· {ago(c.createdAt)}</span>
              {(c.mine || mod) && <button className="m-link" onClick={async () => { if (window.confirm('Delete this comment?')) { await api.forum.removeComment(c.id).catch(() => null); onChange(); } }}>Delete</button>}
            </span>
            <PostBody text={c.body} className="f-comment-body" />
          </div>
        </div>
      ))}
      {open && canWrite && (
        <form className="f-comment-new" onSubmit={send}>
          <input ref={inp} value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a comment…" maxLength={500} autoFocus aria-label="Comment" />
          <EmojiButton onPick={(em) => insertAt(inp.current, text, em, setText)} />
          <button className="f-send" disabled={busy || !text.trim()} aria-label="Send comment">➤</button>
        </form>
      )}
      {err && <p className="err">{err}</p>}
    </div>
  );
}

/** one post with its actions: like, react, comment, edit, delete, report and, for moderators, hide */
export function PostItem({ p, role, onChange, locked = false, opener = false }: { p: ForumPost; role: Role; onChange: () => void; locked?: boolean; opener?: boolean }) {
  const [like, setLike] = useState({ n: p.score, on: p.voted });
  const [editing, setEditing] = useState(false);
  const [commenting, setCommenting] = useState(false);
  const [msg, setMsg] = useState('');
  const mod = isMod(role);
  const act = async (fn: () => Promise<unknown>, done?: string) => {
    setMsg('');
    try { await fn(); if (done === undefined) onChange(); else setMsg(done); } catch (x) { setMsg(errText(x)); }
  };
  if (p.deleted) return <div className="f-post gone"><span className="muted">This post was deleted.</span></div>;
  if (p.hidden && !mod) return <div className="f-post gone"><span className="muted">This post was hidden by a moderator.</span></div>;
  const toggleLike = () => act(async () => { const r = await api.forum.vote(p.id, !like.on); setLike({ n: r.score, on: r.voted }); }, '');
  const canWrite = !locked || mod;
  const nComments = p.comments?.length ?? 0;
  return (
    <div className={'f-post' + (p.hidden ? ' is-hidden' : '') + (p.kind === 'dispute' ? ' dispute' : '') + (opener ? ' opener' : '')}>
      <div className="f-post-top">
        <Avatar a={p.author} size={36} />
        <Who a={p.author} at={p.createdAt} edited={p.editedAt} />
      </div>
      {p.kind === 'dispute' && <span className="f-tag bad">{p.resolved ? 'Answer dispute · reviewed' : 'Says the answer is wrong'}</span>}
      {p.hidden && <span className="f-tag">Hidden from members</span>}
      {editing
        ? <Composer initial={p.body} placeholder="" cta="Save" autoFocus onCancel={() => setEditing(false)}
            onSubmit={async (b) => { await api.forum.edit(p.id, b); setEditing(false); onChange(); }} />
        : <PostBody text={p.body} />}
      {!editing && <Reactions p={p} disabled={!canWrite} />}
      {!editing && (
        <div className="f-actions">
          <button className={'f-like' + (like.on ? ' on' : '')} onClick={toggleLike} disabled={p.mine} aria-pressed={like.on}
            aria-label={`${like.on ? 'Unlike' : 'Like'}, ${like.n} ${like.n === 1 ? 'like' : 'likes'}`}
            title={p.mine ? 'Likes on your post' : like.on ? 'Unlike' : 'Like'}>{like.on ? '♥' : '♡'} {like.n || ''} <span>{like.n === 1 ? 'Like' : 'Likes'}</span></button>
          {canWrite && <button className="f-act" onClick={() => setCommenting((c) => !c)} aria-expanded={commenting} aria-label={`Comment, ${nComments} ${nComments === 1 ? 'comment' : 'comments'}`}>💬 {nComments || ''} <span>{nComments === 1 ? 'Comment' : 'Comments'}</span></button>}
          <span className="f-grow" />
          {p.mine && !p.hidden && !locked && <button className="m-link" onClick={() => setEditing(true)}>Edit</button>}
          {(p.mine || mod) && <button className="m-link" onClick={() => window.confirm('Delete this post?') && act(() => api.forum.remove(p.id))}>Delete</button>}
          {!p.mine && <button className="m-link" onClick={() => {
            const reason = window.prompt('Why are you reporting this post? (optional)');
            if (reason !== null) act(() => api.forum.report(p.id, reason), 'Reported. A moderator will look at it.');
          }}>Report</button>}
          {mod && <button className="m-link" onClick={() => act(() => api.forum.hide(p.id, !p.hidden))}>{p.hidden ? 'Unhide' : 'Hide'}</button>}
          {msg && <span className="muted f-msg">{msg}</span>}
        </div>
      )}
      <Comments p={p} open={commenting} canWrite={canWrite} mod={mod} onChange={onChange} />
    </div>
  );
}

/** a question's discussion, shown under the answer once it is revealed */
export function QuestionDiscussion({ qid }: { qid: number }) {
  const [open, setOpen] = useState(false);
  const [rev, setRev] = useState(0);
  const d = useAsync(() => api.forum.question(qid), [qid, rev]);
  const n = d.data?.thread?.postCount ?? 0;
  const posts = d.data?.posts ?? [];
  const role = d.data?.viewer.role ?? 'user';
  const best = posts.find((p) => !p.deleted && !p.hidden && p.score > 0);
  return (
    <div className="f-qd">
      <div className="f-qd-head">
        <button className="m-link" onClick={() => setOpen((o) => !o)}>
          {open ? 'Hide discussion' : n ? `Discussion (${n})` : 'Discuss this question'}
        </button>
        {d.data?.thread && <Link className="m-link" to={`/forum/t/${d.data.thread.id}`}>Open in forum</Link>}
      </div>
      {!open && best && (
        <div className="f-best"><span className="f-tag good">Top explanation · ♥ {best.score}</span><PostBody text={best.body.length > 280 ? best.body.slice(0, 277) + '…' : best.body} /></div>
      )}
      {open && (
        <>
          {d.loading && !d.data && <Loading />}
          {d.error && <p className="err">{d.error}</p>}
          {posts.map((p) => <PostItem key={p.id} p={p} role={role} onChange={() => setRev((x) => x + 1)} locked={d.data?.thread?.locked} />)}
          {d.data?.thread?.locked && !isMod(role)
            ? <p className="muted">This discussion is closed.</p>
            : <Composer dispute placeholder={n ? 'Add your explanation or question…' : 'Be the first to explain this answer…'}
                onSubmit={async (body, dispute) => { await api.forum.questionPost(qid, body, dispute); setRev((x) => x + 1); }} />}
        </>
      )}
    </div>
  );
}
