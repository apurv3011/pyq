import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import type { Period } from '../types';
import { FollowButton, PERIODS } from './Friends';
import { useAsync } from '../lib/useAsync';
import { Avatar } from '../lib/Forum';
import { ago } from '../lib/time';
import { Loading } from '../lib/Shimmer';

/** someone's public page: name, @username, bio, practice stats (side by side with yours) and forum activity. Never the email. */
export default function Person() {
  const username = useParams().username ?? '';
  const p = useAsync(() => api.person(username), [username]);
  const threads = useAsync(() => api.forum.threads({ user: username, sort: 'new', limit: '10' }), [username]);
  const [period, setPeriod] = useState<Period>('all');
  const cmp = useAsync(() => api.friends.compare(username, period), [username, period]);
  if (p.error) return <div className="f-page"><Link to="/forum" className="back">← Forum</Link><p className="err">{p.error}</p></div>;
  if (!p.data) return <Loading />;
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
        {u.me ? <Link className="m-btn ghost u-edit" to="/profile">Edit profile</Link> : cmp.data && (
          <div className="u-edit fr-person-acts">
            <FollowButton username={u.username} initial={cmp.data.following} onChange={cmp.reload} />
            <Link className="m-btn ghost" to={`/friends?tab=challenges&to=${u.username}`}>Challenge</Link>
          </div>
        )}
      </section>
      {cmp.data && (
        <p className="muted fr-follow-counts">
          <b>{cmp.data.followers}</b> follower{cmp.data.followers === 1 ? '' : 's'} · <b>{cmp.data.followingCount}</b> following
          {cmp.data.followsYou && <span className="f-chip fr-tag">Follows you</span>}
        </p>
      )}
      {cmp.data && <Practice c={cmp.data} period={period} setPeriod={setPeriod} />}
      <h2 className="f-section">Forum</h2>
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

/** their numbers next to yours, then subject by subject */
function Practice({ c, period, setPeriod }: { c: import('../types').Compare; period: Period; setPeriod: (p: Period) => void }) {
  const me = c.me;
  const rows: [string, (s: import('../types').PracticeStats) => string | number][] = [
    ['Correct', (s) => s.correct.toLocaleString('en-IN')], ['Answered', (s) => s.answered.toLocaleString('en-IN')],
    ['Accuracy', (s) => (s.accuracy == null ? '–' : `${s.accuracy}%`)], ['Active days', (s) => s.activeDays],
    ['Streak', (s) => `${s.streak}d`], ['Solved, all time', (s) => s.solved.toLocaleString('en-IN')],
  ];
  const num = (s: import('../types').PracticeStats, i: number) => [s.correct, s.answered, s.accuracy ?? -1, s.activeDays, s.streak, s.solved][i];
  const max = Math.max(1, ...c.subjects.map((s) => Math.max(s.them.solved, s.me?.solved ?? 0)));
  return (
    <>
      <div className="fr-cmp-head">
        <h2 className="f-section">{me ? `You vs @${c.user.username}` : 'Practice'}</h2>
        <div className="f-chips" role="group" aria-label="Period">
          {PERIODS.map(([k, label]) => <button key={k} className={'f-chipbtn' + (period === k ? ' on' : '')} onClick={() => setPeriod(k)}>{label}</button>)}
        </div>
      </div>
      <section className="m-panel fr-cmp">
        <p className="fr-level">{me ? <><span>You: <b>{me.level}</b></span><span>@{c.user.username}: <b>{c.them.level}</b></span></> : <span>Level: <b>{c.them.level}</b> · best streak {c.them.bestStreak}d</span>}</p>
        <table>
          {me && <thead><tr><th /><th>You</th><th>@{c.user.username}</th></tr></thead>}
          <tbody>
            {rows.map(([label, f], i) => {
              const a = me ? num(me, i) : 0, b = num(c.them, i);
              return (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {me && <td className={a > b ? 'win' : ''}>{f(me)}</td>}
                  <td className={me && b > a ? 'win' : ''}>{f(c.them)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      {c.subjects.length > 0 && (
        <section className="m-panel fr-subjects">
          <div className="h-panel-head"><h3>Solved by subject · all time</h3>{me && <span className="fr-legend"><i className="you" />You <i className="them" />@{c.user.username}</span>}</div>
          {c.subjects.map((s) => (
            <div key={s.slug} className="fr-subj">
              <span className="fr-subj-n">{s.name}</span>
              <div className="fr-bars">
                {s.me && <span className="you" style={{ width: `${(100 * s.me.solved) / max}%` }} title={`You: ${s.me.solved} solved of ${s.me.attempted}`} />}
                <span className="them" style={{ width: `${(100 * s.them.solved) / max}%` }} title={`@${c.user.username}: ${s.them.solved} solved of ${s.them.attempted}`} />
              </div>
              <span className="fr-subj-v muted">{s.me ? `${s.me.solved} · ${s.them.solved}` : `${s.them.solved} of ${s.them.attempted}`}</span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
