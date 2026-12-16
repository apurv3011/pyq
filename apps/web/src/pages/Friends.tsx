import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import type { Challenge, ChallengePlayer, LeaderRow, Period, Person } from '../types';
import { useAsync } from '../lib/useAsync';
import { Avatar } from '../lib/Forum';
import { Icon } from '../lib/Icons';
import { ago } from '../lib/time';
import { withReplace } from '../lib/startQuiz';

export const PERIODS: [Period, string][] = [['week', '7 days'], ['month', '30 days'], ['all', 'All time']];
type Metric = 'correct' | 'answered' | 'accuracy' | 'streak' | 'solved';
const METRICS: [Metric, string, string][] = [
  ['correct', 'Correct', 'correct answers'], ['answered', 'Answered', 'questions answered'], ['accuracy', 'Accuracy', 'accuracy (10+ answers)'],
  ['streak', 'Streak', 'day streak'], ['solved', 'Solved', 'questions solved, all time'],
];
/** accuracy only counts with 10 or more answers, so one lucky answer does not top the board */
const score = (r: LeaderRow, m: Metric) => (m === 'accuracy' ? (r.answered >= 10 ? r.accuracy ?? 0 : -1) : r[m]);
export const show = (r: LeaderRow, m: Metric) =>
  m === 'accuracy' ? (r.answered >= 10 ? `${r.accuracy}%` : '–') : m === 'streak' ? `${r.streak}d` : r[m].toLocaleString('en-IN');
export function ranked(rows: LeaderRow[], m: Metric = 'correct') {
  return [...rows].sort((a, b) => score(b, m) - score(a, m) || b.answered - a.answered || (a.me ? -1 : b.me ? 1 : 0));
}
const fmtTime = (s?: number | null) => (s == null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const err = (e: unknown) => (e instanceof ApiError ? e.friendly : String((e as Error).message ?? e));

/** follow / unfollow by username; keeps its own state so lists don't need reloading */
export function FollowButton({ username, initial, small = false, onChange }: { username: string; initial: boolean; small?: boolean; onChange?: (on: boolean) => void }) {
  const [on, set] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => set(initial), [initial]);
  const toggle = async () => {
    setBusy(true);
    try { const r = await api.friends.follow(username, !on); set(r.following); onChange?.(r.following); }
    catch (e) { alert(err(e)); }
    finally { setBusy(false); }
  };
  return (
    <button className={'m-btn' + (on ? ' ghost' : '') + (small ? ' sm' : '')} disabled={busy} onClick={toggle} aria-pressed={on}
      aria-label={on ? `Unfollow @${username}` : `Follow @${username}`}>
      {on ? 'Following' : 'Follow'}
    </button>
  );
}

export default function Friends() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') ?? 'board';
  const go = (t: string) => setSp(t === 'board' ? {} : { tab: t }, { replace: true });
  const ch = useAsync(() => api.challenges.list(), []);
  return (
    <div className="f-page fr-page">
      <header className="fr-head">
        <h1>Friends</h1>
        <p className="muted">Follow people you prepare with, see how they're doing, and challenge them to the same questions.</p>
      </header>
      <div className="fr-tabs" role="tablist">
        {[['board', 'Leaderboard'], ['challenges', 'Challenges'], ['people', 'People']].map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => go(k)}>
            {label}{k === 'challenges' && !!ch.data?.waiting && <span className="fr-dot">{ch.data.waiting}</span>}
          </button>
        ))}
      </div>
      {tab === 'board' && <Board />}
      {tab === 'people' && <People />}
      {tab === 'challenges' && <Challenges list={ch.data?.challenges} error={ch.error} reload={ch.reload} />}
    </div>
  );
}

function Board() {
  const [period, setPeriod] = useState<Period>('week');
  const [metric, setMetric] = useState<Metric>('correct');
  const b = useAsync(() => api.friends.leaderboard(period), [period]);
  const rows = b.data ? ranked(b.data.rows, metric) : [];
  return (
    <>
      <div className="f-chips fr-chips" role="group" aria-label="Period">
        {PERIODS.map(([k, label]) => <button key={k} className={'f-chipbtn' + (period === k ? ' on' : '')} onClick={() => setPeriod(k)}>{label}</button>)}
        <span className="f-chip-sep" aria-hidden />
        {METRICS.map(([k, label]) => <button key={k} className={'f-chipbtn outline' + (metric === k ? ' on' : '')} onClick={() => setMetric(k)}>{label}</button>)}
      </div>
      {b.error && <p className="err">{b.error}</p>}
      {!b.data && !b.error && <p className="muted">Loading…</p>}
      {b.data && rows.length <= 1 && (
        <div className="m-panel fr-empty">
          <Icon name="friends" size={28} />
          <p><b>Your circle is just you so far.</b><br /><span className="muted">Follow people to see them here and compete on the same numbers.</span></p>
          <Link className="m-btn" to="/friends?tab=people">Find people</Link>
        </div>
      )}
      {rows.length > 1 && (
        <ol className="m-panel fr-board">
          {rows.map((r, i) => (
            <li key={r.id} className={r.me ? 'me' : ''}>
              <span className={'fr-rank' + (i < 3 ? ` top${i + 1}` : '')}>{i + 1}</span>
              <Avatar a={r} size={36} />
              <Link to={`/u/${r.username}`} className="fr-who">
                <b>{r.me ? 'You' : r.name || r.username}</b>
                <small className="muted">@{r.username} · {r.level}{r.streak > 0 ? ` · 🔥 ${r.streak}` : ''}</small>
              </Link>
              <span className="fr-val"><b>{show(r, metric)}</b><small className="muted">{METRICS.find((m) => m[0] === metric)![1].toLowerCase()}</small></span>
            </li>
          ))}
        </ol>
      )}
      {rows.length > 1 && <p className="muted fr-note">{period === 'all' ? 'All time' : `Last ${period === 'week' ? 7 : 30} days`} · ranked by {METRICS.find((m) => m[0] === metric)![2]}. Open someone to compare subject by subject.</p>}
    </>
  );
}

function People() {
  const [term, setTerm] = useState('');
  const [found, setFound] = useState<(Person & { following: boolean })[] | null>(null);
  const lists = useAsync(() => api.friends.lists(), []);
  useEffect(() => {
    const t = term.trim();
    if (t.replace(/^@/, '').length < 2) { setFound(null); return; }
    const h = setTimeout(() => api.friends.search(t).then(setFound, () => setFound([])), 250);
    return () => clearTimeout(h);
  }, [term]);
  return (
    <>
      <label className="f-search fr-search">
        <Icon name="search" size={18} />
        <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Find people by @username or name" aria-label="Find people" />
      </label>
      {found && (
        <section className="m-panel fr-list">
          {found.length === 0 && <p className="muted m-empty">No one matches “{term.trim()}”.</p>}
          {found.map((u) => <PersonRow key={u.id} u={u}><FollowButton small username={u.username} initial={u.following} onChange={lists.reload} /></PersonRow>)}
        </section>
      )}
      {lists.error && <p className="err">{lists.error}</p>}
      {lists.data && (
        <>
          <h2 className="f-section">Following · {lists.data.following.length}</h2>
          <section className="m-panel fr-list">
            {lists.data.following.length === 0 && <p className="muted m-empty">You don't follow anyone yet. Search above, or tap Follow on someone's profile in the forum.</p>}
            {lists.data.following.map((u) => (
              <PersonRow key={u.id} u={u} note={u.followsYou ? 'Follows you' : ''}>
                <Link className="m-btn ghost sm fr-chbtn" to={`/friends?tab=challenges&to=${u.username}`} aria-label={`Challenge @${u.username}`}><Icon name="trophy" size={15} /><span>Challenge</span></Link>
                <FollowButton small username={u.username} initial onChange={lists.reload} />
              </PersonRow>
            ))}
          </section>
          <h2 className="f-section">Followers · {lists.data.followers.length}</h2>
          <section className="m-panel fr-list">
            {lists.data.followers.length === 0 && <p className="muted m-empty">No followers yet.</p>}
            {lists.data.followers.map((u) => (
              <PersonRow key={u.id} u={u}><FollowButton small username={u.username} initial={u.following} onChange={lists.reload} /></PersonRow>
            ))}
          </section>
        </>
      )}
    </>
  );
}

function PersonRow({ u, note, children }: { u: Person; note?: string; children?: React.ReactNode }) {
  return (
    <div className="fr-row">
      <Avatar a={u} size={36} />
      <Link to={`/u/${u.username}`} className="fr-who">
        <b>{u.name || u.username}</b>
        <small className="muted">@{u.username}{note ? ` · ${note}` : ''}</small>
      </Link>
      <span className="fr-acts">{children}</span>
    </div>
  );
}

// ---------------------------------------------------------------- challenges
export function usePlay() {
  const nav = useNavigate();
  return async (c: Pick<Challenge, 'id' | 'myQuizId' | 'myStatus'>) => {
    if (c.myQuizId && c.myStatus !== 'waiting') return nav(`/quiz/${c.myQuizId}`);
    try {
      const r = await withReplace((rep) => api.challenges.play(c.id, rep));
      if (r) nav(`/quiz/${r.id}`);
    } catch (e) { alert(err(e)); }
  };
}

function Challenges({ list, error, reload }: { list?: Challenge[]; error?: string; reload: () => void }) {
  const [sp] = useSearchParams();
  const [open, setOpen] = useState(!!(sp.get('to') || sp.get('quiz')));
  return (
    <>
      {open ? <NewChallenge onClose={() => setOpen(false)} /> : (
        <button className="m-btn fr-new" onClick={() => setOpen(true)}><Icon name="trophy" size={18} /> New challenge</button>
      )}
      {error && <p className="err">{error}</p>}
      {!list && !error && <p className="muted">Loading…</p>}
      {list && list.length === 0 && !open && <p className="muted">No challenges yet. Send one: everyone gets the same questions as a timed exam, and the best marks win.</p>}
      <div className="fr-challenges">
        {list?.map((c) => <ChallengeCard key={c.id} c={c} reload={reload} />)}
      </div>
    </>
  );
}

export function statusText(c: Challenge) {
  const me = c.players.find((p) => p.me);
  if (c.myStatus === 'finished' && me?.rank) {
    const done = c.players.filter((p) => p.rank).length;
    return done > 1 ? `You're #${me.rank} of ${done} finished` : 'You finished · waiting for others';
  }
  if (c.myStatus === 'playing') return 'In progress';
  if (c.declined) return 'You declined';
  return c.mine ? 'Your turn too' : 'Your turn';
}

function ChallengeCard({ c, reload }: { c: Challenge; reload: () => void }) {
  const play = usePlay();
  const others = c.players.filter((p) => !p.me);
  return (
    <article className={'m-panel fr-ch' + (c.myStatus === 'waiting' && !c.declined ? ' turn' : '')}>
      <Link to={`/challenge/${c.id}`} className="fr-ch-main">
        <b>{c.title}</b>
        <small className="muted">{c.mine ? `You challenged ${others.map((p) => '@' + p.user.username).join(', ')}` : `From @${c.from.username}`} · {ago(c.createdAt)}</small>
        <span className="fr-faces">{c.players.map((p) => <span key={p.user.id} className={'fr-face ' + p.status} title={`@${p.user.username}: ${p.status}`}><Avatar a={p.user} size={24} /></span>)}</span>
      </Link>
      <div className="fr-ch-side">
        <span className="fr-ch-status">{statusText(c)}</span>
        {c.myStatus === 'finished'
          ? <Link className="m-btn ghost sm" to={`/challenge/${c.id}`}>Results</Link>
          : <button className="m-btn sm" onClick={() => play(c)}>{c.myStatus === 'playing' ? 'Resume' : 'Play'}</button>}
        {!c.mine && c.myStatus === 'waiting' && !c.declined && (
          <button className="m-link fr-decline" onClick={async () => { await api.challenges.decline(c.id); reload(); }}>Decline</button>
        )}
      </div>
    </article>
  );
}

function NewChallenge({ onClose }: { onClose: () => void }) {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const quizId = Number(sp.get('quiz')) || undefined;
  const lists = useAsync(() => api.friends.lists(), []);
  const subjects = useAsync(() => api.subjects(), []);
  const [to, setTo] = useState<string[]>(sp.get('to') ? [sp.get('to')!] : []);
  const [subject, setSubject] = useState('');
  const [size, setSize] = useState(10);
  const [negative, setNegative] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const people = lists.data?.following ?? [];
  // someone named in the link but not followed yet still shows, so a challenge from their profile works
  const extra = to.filter((u) => !people.some((p) => p.username === u));
  const flip = (u: string) => setTo((t) => (t.includes(u) ? t.filter((x) => x !== u) : [...t, u]));
  const send = async () => {
    setBusy(true); setMsg('');
    try {
      const c = await api.challenges.create({ to, quizId, ...(quizId ? {} : { subjects: subject ? [subject] : [], size, negative }) });
      nav(`/challenge/${c.id}`);
    } catch (e) { setMsg(err(e)); setBusy(false); }
  };
  return (
    <section className="m-panel fr-form">
      <div className="h-panel-head"><h3>New challenge</h3><button className="m-link" onClick={onClose}>Cancel</button></div>
      <p className="muted">Everyone gets the same questions as a timed exam (72 seconds a question). Scores show once you've finished yours.</p>
      <h4>Who</h4>
      {lists.data && people.length === 0 && extra.length === 0 && <p className="muted">Follow someone first, then challenge them. <Link to="/friends?tab=people">Find people</Link></p>}
      <div className="fr-pick">
        {[...extra.map((u) => ({ username: u, name: '', avatarUrl: '', id: -1 })), ...people].map((p) => (
          <button key={p.username} className={'fr-pickbtn' + (to.includes(p.username) ? ' on' : '')} onClick={() => flip(p.username)} aria-pressed={to.includes(p.username)}>
            <Avatar a={p} size={22} />@{p.username}
          </button>
        ))}
      </div>
      {quizId ? <p className="fr-from-quiz">Using the questions from your finished quiz, with your score already in.</p> : (
        <>
          <h4>Questions</h4>
          <div className="fr-opts">
            <select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject">
              <option value="">All subjects</option>
              {subjects.data?.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
            </select>
            <div className="fr-size" role="group" aria-label="How many questions">
              {[5, 10, 20].map((n) => <button key={n} className={size === n ? 'on' : ''} onClick={() => setSize(n)}>{n}</button>)}
            </div>
            <label className="fr-neg"><input type="checkbox" checked={negative} onChange={(e) => setNegative(e.target.checked)} /> Negative marking</label>
          </div>
        </>
      )}
      {msg && <p className="err">{msg}</p>}
      <button className="m-btn" disabled={busy || to.length === 0} onClick={send}>{busy ? 'Sending…' : `Send challenge${to.length > 1 ? ` to ${to.length}` : ''}`}</button>
    </section>
  );
}

export function PlayerRow({ p, total }: { p: ChallengePlayer; total: number }) {
  const label = { waiting: 'Not started', playing: 'Playing now', finished: 'Finished', declined: 'Declined' }[p.status];
  return (
    <li className={'fr-player' + (p.me ? ' me' : '')}>
      <span className={'fr-rank' + (p.rank && p.rank <= 3 ? ` top${p.rank}` : '')}>{p.rank ?? '–'}</span>
      <Avatar a={p.user} size={36} />
      <Link to={`/u/${p.user.username}`} className="fr-who">
        <b>{p.me ? 'You' : p.user.name || p.user.username}{p.sender && <span className="f-chip fr-tag">sent it</span>}</b>
        <small className="muted">@{p.user.username} · {label}{p.timeSec != null ? ` · ${fmtTime(p.timeSec)}` : ''}</small>
      </Link>
      {p.marks !== undefined
        ? <span className="fr-val"><b>{p.correct}/{total}</b><small className="muted">{p.marks} marks</small></span>
        : p.status === 'finished' ? <span className="fr-val"><small className="muted">hidden</small></span> : null}
    </li>
  );
}
