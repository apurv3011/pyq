import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { Avatar } from '../lib/Forum';
import { ago } from '../lib/time';

/** someone's public page: name, @username, bio and forum activity. No email or progress. */
export default function Person() {
  const username = useParams().username ?? '';
  const p = useAsync(() => api.person(username), [username]);
  const threads = useAsync(() => api.forum.threads({ user: username, sort: 'new', limit: '10' }), [username]);
  if (p.error) return <div className="f-page"><Link to="/forum" className="back">← Forum</Link><p className="err">{p.error}</p></div>;
  if (!p.data) return <p className="muted">Loading…</p>;
  const u = p.data;
  const joined = new Date(u.joinedAt.replace(' ', 'T') + 'Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  return (
    <div className="f-page u-page">
      <Link to="/forum" className="back">← Forum</Link>
      <section className="u-card m-panel">
        <Avatar a={u} size={72} />
        <div className="u-who">
          <h1>{u.name || u.username}</h1>
          <p className="u-handle">@{u.username}{u.role !== 'user' && <span className={'f-role ' + u.role}>{u.role === 'admin' ? 'Admin' : 'Mod'}</span>}</p>
          {u.bio && <p className="u-bio">{u.bio}</p>}
          <p className="muted u-facts">
            {u.targetExam && <span>🎯 {u.targetExam}</span>}
            {u.location && <span>📍 {u.location}</span>}
            <span>Joined {joined}</span>
          </p>
        </div>
        {u.me && <Link className="m-btn ghost u-edit" to="/profile">Edit profile</Link>}
      </section>
      <div className="u-stats">
        <div><b>{u.stats.threads}</b><span className="muted">threads</span></div>
        <div><b>{u.stats.posts}</b><span className="muted">posts</span></div>
        <div><b>{u.stats.likes}</b><span className="muted">likes received</span></div>
      </div>
      <h2 className="f-section">Threads by @{u.username}</h2>
      {threads.data?.items.length === 0 && <p className="muted">No threads yet.</p>}
      <div className="f-posts">
        {threads.data?.items.map((t) => (
          <Link key={t.id} to={`/forum/t/${t.id}`} className="m-row u-thread">
            <span className="m-row-t">{t.title}</span>
            <span className="muted">♥ {t.score} · 💬 {Math.max(0, t.postCount - 1)} · {ago(t.createdAt)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
