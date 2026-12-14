import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { Composer, errText, isMod, PostItem } from '../lib/Forum';

export default function ForumThread() {
  const id = Number(useParams().id);
  const [rev, setRev] = useState(0);
  const [peek, setPeek] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [msg, setMsg] = useState('');
  const d = useAsync(() => api.forum.thread(id), [id, rev]);
  const reload = () => setRev((x) => x + 1);

  if (d.error) return <div className="f-page"><Link to="/forum" className="back">← Forum</Link><p className="err">{d.error}</p></div>;
  if (!d.data) return <p className="muted">Loading…</p>;
  const { thread: t, posts, question, viewer } = d.data;
  const mod = isMod(viewer.role);
  const mine = posts[0]?.mine && !t.questionId;
  // a question's discussion gives the answer away: hidden until you have answered it, unless you choose to look
  const spoiler = !!question && !question.attempted && !peek;
  const flag = async (b: { pinned?: boolean; locked?: boolean; hidden?: boolean; title?: string }) => {
    setMsg('');
    try { await api.forum.updateThread(t.id, b); setRenaming(false); reload(); } catch (x) { setMsg(errText(x)); }
  };

  return (
    <div className="f-page f-thread">
      <Link to={t.questionId ? '/forum?category=question' : `/forum?category=${t.category}`} className="back">← Forum</Link>
      <header className="f-thread-head">
        {renaming
          ? <form className="f-rename" onSubmit={(e) => { e.preventDefault(); flag({ title: String(new FormData(e.currentTarget).get('title')) }); }}>
              <input name="title" defaultValue={t.title} maxLength={150} autoFocus />
              <button className="m-btn">Save</button><button type="button" className="m-link" onClick={() => setRenaming(false)}>Cancel</button>
            </form>
          : <h1>{t.title}</h1>}
        <div className="f-thread-tags">
          {t.pinned && <span className="f-tag">Pinned</span>}
          {t.locked && <span className="f-tag">Locked</span>}
          {t.hidden && <span className="f-tag bad">Hidden from members</span>}
          {(mine || mod) && !t.questionId && !renaming && <button className="m-link" onClick={() => setRenaming(true)}>Rename</button>}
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
        <div className="f-posts">
          {posts.map((p) => <PostItem key={p.id} p={p} role={viewer.role} onChange={reload} locked={t.locked} />)}
        </div>
      )}

      {!spoiler && (t.locked && !mod
        ? <p className="muted center">This thread is locked. No new replies.</p>
        : <div className="f-reply"><Composer placeholder="Write a reply…" cta="Reply" dispute={!!question}
            onSubmit={async (body, dispute) => { if (question) await api.forum.questionPost(question.id, body, dispute); else await api.forum.reply(t.id, body); reload(); }} /></div>)}
    </div>
  );
}
