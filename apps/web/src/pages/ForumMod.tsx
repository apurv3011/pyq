import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { Avatar, errText, PostBody, Who } from '../lib/Forum';
import { Loading } from '../lib/Shimmer';

export default function ForumMod() {
  const [rev, setRev] = useState(0);
  const [msg, setMsg] = useState('');
  const [name, setName] = useState('');
  const d = useAsync(() => api.forum.mod(), [rev]);
  const run = async (fn: () => Promise<unknown>, done = '') => {
    setMsg('');
    try { await fn(); setMsg(done); setRev((x) => x + 1); } catch (x) { setMsg(errText(x)); }
  };

  if (d.error) return <div className="f-page"><Link to="/forum" className="back">← Forum</Link><p className="err">{d.error}</p></div>;
  if (!d.data) return <Loading />;
  const { reports, disputes, moderators, viewer } = d.data;

  return (
    <div className="f-page">
      <Link to="/forum" className="back">← Forum</Link>
      <header className="m-head"><div><h1>Moderation</h1><p className="muted">Reported posts, answer disputes{viewer.role === 'admin' ? ' and moderators' : ''}.</p></div></header>
      {msg && <p className="muted">{msg}</p>}

      <section className="m-panel">
        <h3>Reported posts <small className="muted">{reports.length}</small></h3>
        {!reports.length && <p className="muted m-empty">Nothing reported.</p>}
        {reports.map((r) => (
          <div key={r.postId} className="f-mod-item">
            <div className="f-post">
              <Avatar a={r.author} />
              <div className="f-post-main">
                <Who a={r.author} at={r.createdAt} />
                <Link className="muted f-mod-where" to={`/forum/t/${r.threadId}`}>in “{r.threadTitle}”</Link>
                <PostBody text={r.body} />
                <p className="f-mod-why"><b>{r.reports} report{r.reports === 1 ? '' : 's'}</b>{r.reasons.length > 0 && <>: {r.reasons.join(' · ')}</>}</p>
                <div className="f-actions">
                  <button className="m-btn" onClick={() => run(() => api.forum.resolveReport(r.postId, 'hide'), 'Post hidden.')}>Hide post</button>
                  <button className="m-btn ghost" onClick={() => run(() => api.forum.resolveReport(r.postId, 'dismiss'), 'Reports dismissed.')}>Keep it</button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </section>

      <section className="m-panel">
        <h3>Answer disputes <small className="muted">{disputes.length}</small></h3>
        <p className="muted f-hint">Members who think a question's official answer is wrong. Check the question, fix it in the data if needed, then mark it reviewed.</p>
        {!disputes.length && <p className="muted m-empty">No open disputes.</p>}
        {disputes.map((x) => (
          <div key={x.postId} className="f-mod-item">
            <div className="f-post">
              <Avatar a={x.author} />
              <div className="f-post-main">
                <Who a={x.author} at={x.createdAt} />
                <span className="muted f-mod-where">Question #{x.questionId}: {x.title}</span>
                <PostBody text={x.body} />
                <div className="f-actions">
                  <Link className="m-btn ghost" to={`/practice?id=${x.questionId}`}>Open question</Link>
                  <Link className="m-btn ghost" to={`/forum/t/${x.threadId}`}>Discussion</Link>
                  <button className="m-btn" onClick={() => run(() => api.forum.resolveDispute(x.postId), 'Marked as reviewed.')}>Mark reviewed</button>
                </div>
              </div>
            </div>
          </div>
        ))}
      </section>

      <section className="m-panel">
        <h3>Moderators</h3>
        {moderators.map((m) => (
          <div key={m.id} className="f-mod-user">
            <Avatar a={m} size={28} />
            <span><b>@{m.username}</b> <span className="muted">{m.role === 'admin' ? 'Admin' : 'Moderator'}</span></span>
            {viewer.role === 'admin' && m.role === 'moderator' &&
              <button className="m-link" onClick={() => run(() => api.forum.setRole(m.username, 'user'), `@${m.username} is no longer a moderator.`)}>Remove</button>}
          </div>
        ))}
        {!moderators.length && <p className="muted m-empty">No moderators yet. Admins set by FORUM_ADMINS are not listed here.</p>}
        {viewer.role === 'admin' && (
          <form className="f-new-row" onSubmit={(e) => { e.preventDefault(); const u = name.trim(); if (u) run(() => api.forum.setRole(u, 'moderator'), `@${u.replace(/^@/, '')} is now a moderator.`).then(() => setName('')); }}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="@username" aria-label="Username" />
            <button className="m-btn">Make moderator</button>
          </form>
        )}
      </section>
    </div>
  );
}
