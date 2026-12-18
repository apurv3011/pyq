import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { Composer, errText, isMod, parseTagInput, PostItem } from '../lib/Forum';
import { CAT } from './Forum';
import { Loading } from '../lib/Shimmer';

export default function ForumThread() {
  const id = Number(useParams().id);
  const nav = useNavigate();
  const [rev, setRev] = useState(0);
  const [peek, setPeek] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [tagging, setTagging] = useState(false);
  const [msg, setMsg] = useState('');
  const d = useAsync(() => api.forum.thread(id), [id, rev]);
  const reload = () => setRev((x) => x + 1);
  const back = () => (window.history.length > 1 ? nav(-1) : nav('/forum'));

  if (d.error) return <div className="f-page"><Link to="/forum" className="back">← Forum</Link><p className="err">{d.error}</p></div>;
  if (!d.data) return <Loading />;
  const { thread: t, posts, question, viewer } = d.data;
  const mod = isMod(viewer.role);
  const mine = posts[0]?.mine && !t.questionId;
  // a question's discussion gives the answer away: hidden until you have answered it, unless you choose to look
  const spoiler = !!question && !question.attempted && !peek;
  const flag = async (b: { pinned?: boolean; locked?: boolean; hidden?: boolean; title?: string; tags?: string[] }) => {
    setMsg('');
    try { await api.forum.updateThread(t.id, b); setRenaming(false); setTagging(false); reload(); } catch (x) { setMsg(errText(x)); }
  };
  // general threads open with their first post; a question's discussion has only replies
  const opener = t.questionId ? null : posts[0] ?? null;
  const replies = t.questionId ? posts : posts.slice(1);
  const label = t.questionId ? 'Question' : CAT[t.category]?.name ?? t.category;

  return (
    <div className={'f-page f-thread ' + (CAT[t.category]?.tone ?? '')}>
      <div className="f-thread-nav">
        <button className="f-round" onClick={back} aria-label="Back">‹</button>
        <span className="f-badge cat">{CAT[t.category]?.icon} {label}</span>
        {t.pinned && <span className="f-badge">📌 Pinned</span>}
        {t.locked && <span className="f-badge">🔒 Locked</span>}
        {t.hidden && <span className="f-badge bad">Hidden from members</span>}
      </div>

      <header className="f-thread-head">
        {renaming
          ? <form className="f-rename" onSubmit={(e) => { e.preventDefault(); flag({ title: String(new FormData(e.currentTarget).get('title')) }); }}>
              <input name="title" defaultValue={t.title} maxLength={150} autoFocus />
              <button className="m-btn">Save</button><button type="button" className="m-link" onClick={() => setRenaming(false)}>Cancel</button>
            </form>
          : <h1>{t.title}</h1>}
        {tagging
          ? <form className="f-rename" onSubmit={(e) => { e.preventDefault(); flag({ tags: parseTagInput(String(new FormData(e.currentTarget).get('tags'))) }); }}>
              <input name="tags" defaultValue={t.tags.join(', ')} placeholder="polity, art-280" autoFocus aria-label="Tags" />
              <button className="m-btn">Save</button><button type="button" className="m-link" onClick={() => setTagging(false)}>Cancel</button>
            </form>
          : t.tags.length > 0 && <div className="f-tags">{t.tags.map((x) => <Link key={x} className="f-hashtag" to={`/forum?tag=${x}`}>#{x}</Link>)}</div>}
        <div className="f-thread-tools">
          <span className="muted">♥ {t.score} {t.score === 1 ? 'like' : 'likes'} · {posts.length} {posts.length === 1 ? 'post' : 'posts'}</span>
          {(mine || mod) && !t.questionId && !renaming && <button className="m-link" onClick={() => setRenaming(true)}>Rename</button>}
          {(mine || mod) && !tagging && <button className="m-link" onClick={() => setTagging(true)}>{t.tags.length ? 'Edit tags' : 'Add tags'}</button>}
          {mod && <>
            <button className="m-link" onClick={() => flag({ pinned: !t.pinned })}>{t.pinned ? 'Unpin' : 'Pin'}</button>
            <button className="m-link" onClick={() => flag({ locked: !t.locked })}>{t.locked ? 'Unlock' : 'Lock'}</button>
            <button className="m-link" onClick={() => flag({ hidden: !t.hidden })}>{t.hidden ? 'Unhide thread' : 'Hide thread'}</button>
          </>}
          {msg && <span className="err">{msg}</span>}
        </div>
      </header>

      {question && (
        <div className="f-question">
          <p>{question.stem}</p>
          <Link className="m-btn ghost" to={`/practice?id=${question.id}`}>{question.attempted ? 'See the question' : 'Answer it first'} →</Link>
        </div>
      )}

      {spoiler ? (
        <div className="f-spoiler">
          <p>This discussion reveals the answer. Answer the question first, or look anyway.</p>
          <button className="m-btn ghost" onClick={() => setPeek(true)}>Show discussion ({posts.length})</button>
        </div>
      ) : (
        <>
          {opener && <PostItem p={opener} role={viewer.role} onChange={reload} locked={t.locked} opener />}
          <h2 className="f-section">{replies.length} {replies.length === 1 ? 'reply' : 'replies'}</h2>
          <div className="f-posts">
            {replies.map((p) => <PostItem key={p.id} p={p} role={viewer.role} onChange={reload} locked={t.locked} />)}
            {replies.length === 0 && <p className="muted">No replies yet. Be the first to help.</p>}
          </div>
        </>
      )}

      {!spoiler && (t.locked && !mod
        ? <p className="muted center">This thread is locked. No new replies.</p>
        : <div className="f-reply"><Composer placeholder="Write a reply… @mention someone or add #tags" cta="Reply" dispute={!!question} rows={2}
            onSubmit={async (body, dispute) => { if (question) await api.forum.questionPost(question.id, body, dispute); else await api.forum.reply(t.id, body); reload(); }} /></div>)}
    </div>
  );
}
