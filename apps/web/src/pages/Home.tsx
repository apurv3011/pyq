import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useCachedAsync } from '../lib/cache';
import { Icon } from '../lib/Icons';
import { Avatar } from '../lib/Forum';
import { ago } from '../lib/time';
import type { LeaderRow } from '../types';
import { Loading } from '../lib/Shimmer';

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const plural = (n: number, w: string) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
const examLabel = (name: string) => name.match(/\(([A-Z]+)\)/)?.[1] ?? name.replace(/\s*\(.*\)/, '');
const today = () => new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

export default function Home() {
  const [rev, setRev] = useState(0);
  const [subject, setSubject] = useState('');
  // each part draws at once from what this device saw last, then refreshes
  const subjects = useCachedAsync('subjects', () => api.subjects(), []);
  const d = useCachedAsync(`home:${subject}`, () => api.home(subject), [rev]);
  const forum = useCachedAsync('home-forum', () => api.forum.threads({ limit: '4' }), []);
  const exams = useCachedAsync('exams', () => api.exams(), []);
  const [q, setQ] = useState('');
  const nav = useNavigate();
  if (d.error) return <p className="err">Could not load: {d.error}</p>;
  if (!d.data) return <Loading />;
  const h = d.data;
  const qs = subject ? `?subject=${subject}` : '';
  const max = Math.max(1, ...h.daily.map((x) => x.count));
  const week = h.daily.reduce((a, x) => a + x.count, 0);
  const pct = h.stats.total ? (100 * h.stats.solved) / h.stats.total : 0;

  const discard = async () => {
    if (!h.active || !window.confirm('Discard this quiz? Answers you already gave stay in your history.')) return;
    await api.discardQuiz(h.active.id); setRev((x) => x + 1);
  };

  const tools = [
    { to: '/forum', icon: 'forum', title: 'Forum', sub: 'Ask doubts, discuss answers' },
    { to: '/notebook', icon: 'notebook', title: 'Notebook', sub: h.notebook.count ? `${plural(h.notebook.count, 'question')} to fix` : 'Nothing to fix yet' },
    { to: '/heatmap', icon: 'heatmap', title: 'Memory Heatmap', sub: h.heatmap.weak ? `${plural(h.heatmap.weak, 'weak topic')} to revise` : 'No weak topics yet' },
    { to: '/paper', icon: 'paper', title: 'Question Paper', sub: 'Printable PDF of any topics' },
    { to: '/resources', icon: 'resources', title: 'Resources', sub: 'Books and sources by subject' },
  ] as const;

  return (
    <div className="h-home">
      <header className="h-banner">
        <div className="h-banner-top">
          <div>
            <p className="h-date">{today()}</p>
            <h1>{greeting()}, {h.name.split(' ')[0]}</h1>
            <p className="h-banner-sub">{h.stats.total.toLocaleString()} questions{exams.data ? ` · ${exams.data.filter((e) => e.group && e.count > 0).length} exams` : ''}</p>
          </div>
          <select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject filter">
            <option value="">All subjects</option>
            {subjects.data?.filter((s) => s.count > 0).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
          </select>
        </div>
        <form className="h-search" role="search" onSubmit={(e) => { e.preventDefault(); const t = q.trim(); if (t) nav(`/practice?search=${encodeURIComponent(t)}${subject ? `&subject=${subject}` : ''}`); }}>
          <Icon name="search" size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search questions or topics" aria-label="Search questions" />
          {q && <button type="submit" className="m-btn">Search</button>}
        </form>
      </header>

      {exams.data && (
        <nav className="h-chips" aria-label="Practise by exam">
          {exams.data.filter((e) => e.group && e.count > 0).sort((a, b) => b.count - a.count).map((e) => (
            <Link key={e.slug} to={`/practice?exam=${e.slug}${subject ? `&subject=${subject}` : ''}`} className="h-chip" title={`${e.name}: ${e.count.toLocaleString()} questions`}>
              {examLabel(e.name)} <small>{e.count.toLocaleString()}</small>
            </Link>
          ))}
        </nav>
      )}

      {h.active && (
        <div className="m-resume">
          <span className="m-dot" />
          <div>
            <b>{h.active.mode === 'exam' ? 'Exam in progress' : 'Quiz in progress'}</b>
            <span className="muted">{h.active.title} · {h.active.answered}/{h.active.total} answered{h.active.mode === 'exam' ? ' · timer running' : ''}</span>
          </div>
          <button className="m-link" onClick={discard}>Discard</button>
          <Link className="m-btn" to={`/quiz/${h.active.id}`}>Resume</Link>
        </div>
      )}

      <section className="h-top">
        <div className="h-hero">
          <span className="h-eyebrow">{h.subject ? h.subject.name : 'Your progress'}</span>
          <h2><b>{h.stats.solved.toLocaleString()}</b> of {h.stats.total.toLocaleString()} questions solved</h2>
          <div className="h-progress" aria-hidden><i style={{ width: `${Math.max(pct, h.stats.solved ? 1 : 0)}%` }} /></div>
          <p className="muted">
            {h.stats.solved ? `${pct < 1 ? '<1' : Math.round(pct)}% done. ` : ''}Pick subjects, exams and years, or let Smart Quiz bring back what you missed.
          </p>
          <div className="h-act">
            <Link className="m-btn" to={`/quiz/new${qs}`}>Take a quiz →</Link>
            <Link className="m-btn ghost" to={`/practice${qs}`}>Practice</Link>
            {h.smart.queued > 0
              ? <Link className="m-btn ghost" to="/quiz/new?type=smart">Smart Quiz <small>{h.smart.queued}</small></Link>
              : <span className="m-btn ghost off" title="Unlocks after your first mistake">Smart Quiz</span>}
          </div>
        </div>

        <div className="h-today">
          <span className="h-eyebrow">Today</span>
          <div className="h-big"><b>{h.stats.answeredToday}</b><span className="muted">answered</span></div>
          <dl>
            <div><dt className="muted">Streak</dt><dd>{h.streak} {h.streak === 1 ? 'day' : 'days'}</dd></div>
            <div><dt className="muted">Accuracy</dt><dd>{h.stats.accuracy == null ? '—' : `${h.stats.accuracy}%`}</dd></div>
            <div><dt className="muted">This week</dt><dd>{week.toLocaleString()}</dd></div>
          </dl>
          {h.streak === 0 && <p className="h-nudge muted">Answer one question to start a streak.</p>}
        </div>
      </section>

      <div className="h-grid">
        <section className="m-panel">
          <div className="h-panel-head"><h3>Last 7 days</h3><span className="muted">{plural(week, 'answer')}</span></div>
          <div className="h-bars">
            {h.daily.map((x) => (
              <div key={x.date} className={x.today ? 'on' : ''} title={`${x.count} answered, ${x.correct} correct`}>
                <small>{x.count || ''}</small>
                <i style={{ height: `${x.count ? Math.max(6, (x.count / max) * 100) : 0}%` }} />
                <span>{x.label.slice(0, 1)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="m-panel">
          <div className="h-panel-head"><h3>Focus next</h3><Link className="m-link" to="/heatmap">Heatmap</Link></div>
          {h.focus.length === 0
            ? <p className="muted m-empty">Answer 3 or more questions in a topic and your weakest ones show up here.</p>
            : h.focus.map((f) => (
              <Link key={f.topicId} to={`/quiz/new?subject=${f.subject}&topic=${f.topicId}`} className="m-row">
                <span className="m-row-t">{f.name}</span>
                <span className="m-meter"><i style={{ width: `${f.accuracy}%` }} /></span>
                <b>{f.accuracy}%</b>
              </Link>
            ))}
        </section>

        <FriendsCard />

        <section className="m-panel h-community">
          <div className="h-panel-head">
            <h3>Community</h3>
            <Link className="m-link" to="/forum">Open forum</Link>
          </div>
          {forum.error && <p className="muted m-empty">The forum could not be loaded.</p>}
          {!forum.error && !forum.data && <Loading className="m-empty" />}
          {forum.data && forum.data.items.length === 0 && (
            <div className="h-empty-cta">
              <p className="muted m-empty">No discussions yet. Ask a doubt or share how you prepare.</p>
              <Link className="m-btn ghost" to="/forum">Start a thread</Link>
            </div>
          )}
          {forum.data?.items.map((t) => (
            <Link key={t.id} to={`/forum/t/${t.id}`} className="m-row h-thread">
              <Avatar a={t.author} size={30} />
              <span className="m-row-t">
                <span className="h-thread-t">{t.title}</span>
                <small className="muted">@{t.author.username} · {plural(t.postCount, 'post')} · {ago(t.lastPostAt)}</small>
              </span>
              {t.questionId && <span className="f-chip">Question</span>}
            </Link>
          ))}
        </section>

        <section className="m-panel">
          <div className="h-panel-head"><h3>Recent quizzes</h3></div>
          {h.recent.length === 0
            ? <p className="muted m-empty">Your finished quizzes show up here.</p>
            : h.recent.map((r) => (
              <Link key={r.id} to={`/quiz/${r.id}`} className="m-row">
                <span className="m-row-t">{r.title}</span>
                <span className="muted">{ago(r.at)}</span>
                <b>{r.correct}/{r.total}</b>
              </Link>
            ))}
        </section>
      </div>

      <section className="h-tools">
        {tools.map((t) => (
          <Link key={t.to} to={t.to} className="h-tool">
            <span className="m-ico"><Icon name={t.icon} size={18} /></span>
            <span><b>{t.title}</b><small className="muted">{t.sub}</small></span>
          </Link>
        ))}
      </section>
    </div>
  );
}

/** this week among you and the people you follow: the top three, your place, and challenges waiting for you */
function FriendsCard() {
  const b = useCachedAsync('friends-week', () => api.friends.leaderboard('week'), []);
  const ch = useCachedAsync('challenges', () => api.challenges.list(), []);
  const rows: LeaderRow[] = b.data ? [...b.data.rows].sort((x, y) => y.correct - x.correct || y.answered - x.answered || (x.me ? -1 : y.me ? 1 : 0)) : [];
  const mine = rows.findIndex((r) => r.me);
  const ahead = mine > 0 ? rows[mine - 1] : null;
  const show = rows.map((r, i) => ({ r, i })).filter(({ i }) => i < 3 || i === mine);
  const waiting = ch.data?.waiting ?? 0;
  return (
    <section className="m-panel h-friends">
      <div className="h-panel-head">
        <h3>Friends this week</h3>
        <Link className="m-link" to="/friends">Leaderboard</Link>
      </div>
      {waiting > 0 && (
        <Link to="/friends?tab=challenges" className="h-challenge"><Icon name="trophy" size={18} />{waiting === 1 ? 'A challenge is waiting for you' : `${waiting} challenges are waiting for you`}<span aria-hidden>→</span></Link>
      )}
      {b.error && <p className="muted m-empty">Could not load your friends.</p>}
      {!b.data && !b.error && <Loading className="m-empty" />}
      {b.data && rows.length <= 1 && (
        <div className="h-empty-cta">
          <p className="muted m-empty">Follow people you prepare with to compare progress and send challenges.</p>
          <Link className="m-btn ghost" to="/friends?tab=people">Find people</Link>
        </div>
      )}
      {rows.length > 1 && show.map(({ r, i }) => (
        <Link key={r.id} to={r.me ? '/friends' : `/u/${r.username}`} className={'m-row h-friend' + (r.me ? ' me' : '')}>
          <span className={'fr-rank' + (i < 3 ? ` top${i + 1}` : '')}>{i + 1}</span>
          <Avatar a={r} size={28} />
          <span className="m-row-t">{r.me ? 'You' : r.name || r.username}</span>
          <b>{r.correct}</b>
        </Link>
      ))}
      {rows.length > 1 && (
        <p className="muted h-friend-note">
          {mine === 0 ? (rows[0].correct > 0 ? "You're leading your circle this week." : 'Nobody has answered this week yet: take the lead.')
            : ahead ? `${ahead.correct - rows[mine].correct + 1} more correct answers to pass ${ahead.me ? 'them' : '@' + ahead.username}.` : ''}
        </p>
      )}
    </section>
  );
}
