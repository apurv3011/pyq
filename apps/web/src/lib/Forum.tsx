import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api';
import type { ForumAuthor, ForumPost, Role } from '../types';
import { ago } from './time';
import { useAsync } from './useAsync';

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
export const errText = (e: unknown) => (e instanceof ApiError ? e.friendly : String((e as Error)?.message ?? e));
export const isMod = (r?: Role) => r === 'moderator' || r === 'admin';

/** profile picture, or initials when there is none or it fails to load */
export function Avatar({ a, size = 32 }: { a: ForumAuthor | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size, fontSize: Math.round(size * 0.4) };
  if (a?.avatarUrl && !broken) return <img className="f-av" style={style} src={a.avatarUrl} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
  return <span className="f-av ph" style={style} aria-hidden>{a ? initials(a.name || a.username) : '–'}</span>;
}

export function Who({ a, at, edited }: { a: ForumAuthor | null; at: string; edited?: string | null }) {
  return (
    <span className="f-who">
      <b>{a ? `@${a.username}` : 'deleted'}</b>
      {a && a.role !== 'user' && <span className={'f-role ' + a.role}>{a.role === 'admin' ? 'Admin' : 'Mod'}</span>}
      <span className="muted">{ago(at)}{edited ? ' · edited' : ''}</span>
    </span>
  );
}

/** plain text with paragraphs, line breaks and clickable links; never HTML */
export function PostBody({ text }: { text: string }) {
  return (
    <div className="f-body">
      {text.split(/\n{2,}/).map((para, i) => (
        <p key={i}>{para.split('\n').map((line, j) => (
          <Fragment key={j}>{j > 0 && <br />}{line.split(/(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g).map((part, k) => (
            k % 2 ? <a key={k} href={part} target="_blank" rel="noopener noreferrer nofollow ugc">{part}</a> : part
          ))}</Fragment>
        ))}</p>
      ))}
    </div>
  );
}

export function Composer({ onSubmit, placeholder, cta = 'Post', dispute = false, autoFocus = false, initial = '', onCancel }: {
  onSubmit: (body: string, dispute: boolean) => Promise<void>; placeholder: string; cta?: string;
  dispute?: boolean; autoFocus?: boolean; initial?: string; onCancel?: () => void;
}) {
  const [body, setBody] = useState(initial);
  const [isDispute, setDispute] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (body.trim().length < 2 || busy) return;
    setBusy(true); setErr('');
    try { await onSubmit(body.trim(), isDispute); setBody(''); setDispute(false); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  };
  return (
    <form className="f-compose" onSubmit={send}>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={placeholder} maxLength={5000} rows={3} autoFocus={autoFocus}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(e); }} />
      {err && <p className="err">{err}</p>}
      <div className="f-compose-bar">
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

/** one post with its actions: upvote, edit, delete, report and, for moderators, hide */
export function PostItem({ p, role, onChange, locked = false }: { p: ForumPost; role: Role; onChange: () => void; locked?: boolean }) {
  const [score, setScore] = useState({ n: p.score, on: p.voted });
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState('');
  const mod = isMod(role);
  const act = async (fn: () => Promise<unknown>, done?: string) => {
    setMsg('');
    try { await fn(); if (done === undefined) onChange(); else setMsg(done); } catch (x) { setMsg(errText(x)); }
  };
  if (p.deleted) return <div className="f-post gone"><span className="muted">This post was deleted.</span></div>;
  if (p.hidden && !mod) return <div className="f-post gone"><span className="muted">This post was hidden by a moderator.</span></div>;
  const vote = () => act(async () => { const r = await api.forum.vote(p.id, !score.on); setScore({ n: r.score, on: r.voted }); }, '');
  return (
    <div className={'f-post' + (p.hidden ? ' is-hidden' : '') + (p.kind === 'dispute' ? ' dispute' : '')}>
      <Avatar a={p.author} />
      <div className="f-post-main">
        <Who a={p.author} at={p.createdAt} edited={p.editedAt} />
        {p.kind === 'dispute' && <span className="f-tag bad">{p.resolved ? 'Answer dispute · reviewed' : 'Says the answer is wrong'}</span>}
        {p.hidden && <span className="f-tag">Hidden from members</span>}
        {editing
          ? <Composer initial={p.body} placeholder="" cta="Save" autoFocus onCancel={() => setEditing(false)}
              onSubmit={async (b) => { await api.forum.edit(p.id, b); setEditing(false); onChange(); }} />
          : <PostBody text={p.body} />}
        {!editing && (
          <div className="f-actions">
            <button className={'f-vote' + (score.on ? ' on' : '')} onClick={vote} disabled={p.mine} title={p.mine ? 'Your post' : score.on ? 'Remove upvote' : 'Upvote'}>
              ▲ {score.n}
            </button>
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
      </div>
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
        <div className="f-best"><span className="f-tag good">Top explanation · ▲ {best.score}</span><PostBody text={best.body.length > 280 ? best.body.slice(0, 277) + '…' : best.body} /></div>
      )}
      {open && (
        <>
          {d.loading && !d.data && <p className="muted">Loading…</p>}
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
