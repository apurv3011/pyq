import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { useTheme } from '../lib/theme';
import { useAuth } from '../lib/auth';
import { ago } from '../lib/time';
import { avatarSrc, isAvatarCode } from '../lib/avatar';
import { AvatarMaker } from '../lib/AvatarMaker';
import { Badge, badgeLook, levelLook, LEVEL_NAMES } from '../lib/Badge';
import { BadgeShareSheet, NewBadgePopup, ShareButton, type BadgeShareInfo } from '../lib/BadgeShare';
import { svgIn } from '../lib/shareCards';
import type { Activity, Profile, RecentItem, SkillRow, Summary } from '../types';
import { Loading } from '../lib/Shimmer';

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

function Avatar({ p }: { p: Pick<Profile, 'avatarUrl' | 'name'> }) {
  const [broken, setBroken] = useState('');
  return p.avatarUrl && broken !== p.avatarUrl
    ? <img className="avatar" src={avatarSrc(p.avatarUrl)} alt="" referrerPolicy="no-referrer" onError={() => setBroken(p.avatarUrl)} />
    : <div className="avatar ph">{initials(p.name)}</div>;
}

/** profile picture in the edit form: build an avatar, or paste an image URL */
function AvatarField({ name, value, onChange }: { name: string; value: string; onChange: (v: string) => void }) {
  const [making, setMaking] = useState(false);
  const code = isAvatarCode(value);
  return (
    <div className="av-field">
      <span className="av-label">Profile picture</span>
      {making
        ? <AvatarMaker initial={value} onSave={(c) => { onChange(c); setMaking(false); }} onCancel={() => setMaking(false)} />
        : (
          <div className="av-row">
            <Avatar p={{ avatarUrl: value, name }} />
            <div className="av-btns">
              <button type="button" className="btn primary" onClick={() => setMaking(true)}>{code ? 'Edit avatar' : 'Create avatar'}</button>
              {value && <button type="button" className="btn" onClick={() => onChange('')}>Remove</button>}
            </div>
          </div>
        )}
      {!making && (
        <label>Or use an image URL
          <input value={code ? '' : value} onChange={(e) => onChange(e.target.value)} placeholder={code ? 'Using your avatar — paste a URL to replace it' : 'https://…'} />
        </label>
      )}
    </div>
  );
}

/** username input that says, as you type, whether the name is free */
function UsernameField({ value, original, onChange }: { value: string; original: string; onChange: (v: string) => void }) {
  const [state, setState] = useState<{ ok: boolean; msg: string } | null>(null);
  useEffect(() => {
    const u = value.trim().replace(/^@/, '');
    if (!u || u.toLowerCase() === original.toLowerCase()) { setState(null); return; }
    let live = true;
    const t = setTimeout(() => api.usernameCheck(u).then((r) => live && setState({ ok: r.available, msg: r.message }), () => live && setState(null)), 350);
    return () => { live = false; clearTimeout(t); };
  }, [value, original]);
  return (
    <label>Username
      <span className="uname"><span className="muted">@</span><input value={value} onChange={(e) => onChange(e.target.value.replace(/^@/, ''))} placeholder="letters, digits, _" maxLength={30} autoComplete="off" /></span>
      <small className={state ? (state.ok ? 'good' : 'bad') : 'muted'}>{state ? state.msg : 'Your unique name in the forum. Others can @mention you with it.'}</small>
    </label>
  );
}

function EditForm({ p, onDone }: { p: Profile; onDone: (p?: Profile) => void }) {
  const [f, setF] = useState({ ...p, tags: p.tags.join(', ') });
  const [err, setErr] = useState('');
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { memberSince, ...rest } = f; void memberSince;
      onDone(await api.saveProfile({ ...rest, tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean) }));
    } catch (x) { setErr(String((x as Error).message)); }
  };
  const field = (label: string, k: keyof typeof f, ph = '') => (
    <label>{label}<input value={f[k] as string} onChange={set(k)} placeholder={ph} /></label>
  );
  return (
    <form className="edit" onSubmit={save}>
      <AvatarField name={f.name} value={f.avatarUrl} onChange={(avatarUrl) => setF({ ...f, avatarUrl })} />
      {field('Name', 'name')}
      <UsernameField value={f.username} original={p.username} onChange={(username) => setF({ ...f, username })} />
      <label>Bio<textarea value={f.bio} onChange={set('bio')} maxLength={280} rows={3} /></label>
      {field('Target exam', 'targetExam', 'e.g. UPSC CSE Prelims 2027')}
      <label>Exam date<input type="date" value={f.targetDate} onChange={set('targetDate')} /></label>
      {field('Organization', 'organization')}{field('Location', 'location')}
      {field('GitHub', 'github', 'username')}{field('LinkedIn', 'linkedin', 'profile id')}
      {field('Tags', 'tags', 'comma separated, max 10')}
      {err && <p className="err">{err}</p>}
      <div className="row"><button className="btn primary" type="submit">Save</button><button className="btn" type="button" onClick={() => onDone()}>Cancel</button></div>
    </form>
  );
}

/** shows the first `limit` items; the rest sit behind a button */
function More<T>({ items, limit = 5, noun, children }: { items: T[]; limit?: number; noun: string; children: (visible: T[]) => React.ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <>
      {children(all ? items : items.slice(0, limit))}
      {items.length > limit && (
        <button className="morebtn" onClick={() => setAll(!all)} aria-expanded={all}>{all ? 'Show fewer' : `Show ${items.length - limit} more ${noun}`}</button>
      )}
    </>
  );
}

function SkillGroup({ title, color, rows }: { title: string; color: string; rows: SkillRow[] }) {
  if (!rows.length) return null;
  return (
    <div className="skill-group">
      <h4><i style={{ background: color }} />{title}<small>{rows.length}</small></h4>
      <More items={rows} limit={5} noun="topics">
        {(vis) => (
          <div className="chip-row">
            {vis.map((r) => <Link key={r.topicId} className="pill" to={`/practice?subject=${r.subject}&topic=${r.topicId}`}><span className="pn">{r.name}</span><small>×{r.solved}</small></Link>)}
          </div>
        )}
      </More>
    </div>
  );
}

function Ring({ s }: { s: Summary }) {
  const R = 54, C = 2 * Math.PI * R;
  const frac = s.totalQuestions ? s.solved / s.totalQuestions : 0;
  const arc = s.solved ? Math.max(frac, 0.012) * C : 0;
  return (
    <div className="ring-wrap">
      <svg viewBox="0 0 140 140" className="ring">
        <circle cx="70" cy="70" r={R} className="ring-bg" />
        <circle cx="70" cy="70" r={R} className="ring-fg" strokeDasharray={`${arc} ${C}`} transform="rotate(-90 70 70)" />
      </svg>
      <div className="ring-text"><b>{s.solved.toLocaleString()}</b><span>/{s.totalQuestions.toLocaleString()}</span><em>Solved</em></div>
      <div className="ring-sub">{s.attempting.toLocaleString()} Attempting</div>
    </div>
  );
}

function Heatmap({ a }: { a: Activity }) {
  const { cols, months, max } = useMemo(() => {
    const counts = new Map(a.days.map((d) => [d.date, d.count]));
    const start = new Date(a.from + 'T00:00:00Z'); start.setUTCDate(start.getUTCDate() - start.getUTCDay());
    const end = new Date(a.to + 'T00:00:00Z');
    const cols: { date: string; count: number; out: boolean }[][] = [];
    const months: { i: number; label: string }[] = [];
    let lastMonth = -1;
    for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 7)) {
      const week = [];
      for (let k = 0; k < 7; k++) {
        const x = new Date(d); x.setUTCDate(x.getUTCDate() + k);
        const key = x.toISOString().slice(0, 10);
        week.push({ date: key, count: counts.get(key) ?? 0, out: x > end || key < a.from });
      }
      const mid = new Date(d.getTime() + 3 * 864e5);
      if (mid.getUTCMonth() !== lastMonth) { months.push({ i: cols.length, label: mid.toLocaleString('en', { month: 'short', timeZone: 'UTC' }) }); lastMonth = mid.getUTCMonth(); }
      cols.push(week);
    }
    // drop a label when the next month starts within 3 columns (partial month at the edge would collide)
    const shown = months.filter((m, i) => !(months[i + 1] && months[i + 1].i - m.i < 3));
    return { cols, months: shown, max: Math.max(1, ...a.days.map((d) => d.count)) };
  }, [a]);
  const lvl = (c: number) => (c === 0 ? 0 : Math.min(4, Math.ceil((4 * c) / max)));
  const tpl = `repeat(${cols.length}, minmax(8px, 1fr))`;
  return (
    <div className="heat-scroll">
      <div className="heat" style={{ gridTemplateColumns: tpl }}>
        {cols.map((w, i) => (
          <div className="heat-col" key={i}>
            {w.map((c) => <i key={c.date} className={'cell l' + (c.out ? 'x' : lvl(c.count))} title={c.out ? '' : `${c.count} attempt${c.count === 1 ? '' : 's'} on ${c.date}`} />)}
          </div>
        ))}
      </div>
      <div className="heat-months" style={{ gridTemplateColumns: tpl }}>
        {months.map((m) => <span key={m.i} style={{ gridColumn: `${m.i + 1} / span 4` }}>{m.label}</span>)}
      </div>
    </div>
  );
}

const TABS: [string, string][] = [['attempts', 'Recent attempts'], ['wrong', 'To revise'], ['bookmarks', 'Bookmarks'], ['notes', 'Notes']];

function Recent() {
  const [tab, setTab] = useState('attempts');
  const r = useAsync<RecentItem[]>(() => api.recent(tab), [tab]);
  return (
    <div className="pcard">
      <div className="tabs">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {r.error && <p className="err">{r.error}</p>}
      {r.data && r.data.length === 0 && <p className="empty">Nothing here yet.</p>}
      <More items={r.data ?? []} limit={8} noun="attempts">
        {(vis) => (
          <ul className="recent">
            {vis.map((x, i) => (
              <li key={i}>
                <Link to={`/practice?id=${x.questionId}`}>
                  {x.isCorrect !== undefined && <span className={x.isCorrect ? 'ok' : 'no'}>{x.isCorrect ? '✓' : '✗'}</span>}
                  <span className="rt"><span>{x.stem}</span>{x.note && <em>{x.note}</em>}<small>{x.subjectName}</small></span>
                  <small>{ago(x.at)}</small>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </More>
    </div>
  );
}

export default function ProfilePage() {
  const [rev, setRev] = useState(0);
  const prof = useAsync(() => api.profile(), [rev]);
  const sum = useAsync(() => api.summary(), []);
  const act = useAsync(() => api.activity(), []);
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState<BadgeShareInfo | null>(null);
  const [theme, setTheme] = useTheme();
  const { user, logout } = useAuth();
  if (prof.error) return <p className="err">{prof.error}</p>;
  const p = prof.data, s = sum.data, a = act.data;
  if (!p) return <Loading />;
  const next = s?.level.next;
  const earned = s?.badges.filter((b) => b.earned) ?? [];
  const shareFrom = (e: React.MouseEvent<HTMLElement>, info: Omit<BadgeShareInfo, 'svg'>) =>
    setSharing({ ...info, svg: svgIn(e.currentTarget.closest('.pcard.badges, .badge-item')) });
  const row = (icon: string, text: string, href?: string) =>
    <li><span className="ico">{icon}</span>{href ? <a href={href} target="_blank" rel="noreferrer">{text}</a> : text}</li>;
  return (
    <div className="profile">
      <aside className="pside pid">
        <div className="who">
          <Avatar p={p} />
          <div>
            <h2>{p.name}</h2>
            <div><Link className="muted" to={`/u/${p.username}`} title="Your public profile">@{p.username}</Link></div>
            {s && <div className="level">{s.level.name}</div>}
          </div>
        </div>
        {s && next && (
          <div className="lvl-bar" title={`${next.at - s.solved} more solved questions to reach ${next.name}`}>
            <div style={{ width: `${Math.min(100, (100 * s.solved) / next.at)}%` }} />
            <small>{s.solved} / {next.at} to {next.name}</small>
          </div>
        )}
        {editing
          ? <EditForm p={p} onDone={(np) => { setEditing(false); if (np) setRev((x) => x + 1); }} />
          : <>
            {p.bio && <p className="bio">{p.bio}</p>}
            <button className="btn edit-btn" onClick={() => setEditing(true)}>Edit Profile</button>
            <ul className="info">
              {p.targetExam && row('🎯', p.targetExam)}
              {p.organization && row('💼', p.organization)}
              {p.location && row('📍', p.location)}
              {p.github && row('⌥', p.github, `https://github.com/${p.github}`)}
              {p.linkedin && row('in', p.linkedin, `https://www.linkedin.com/in/${p.linkedin}`)}
            </ul>
            {p.tags.length > 0 && <div className="chip-row">{p.tags.map((t) => <span className="pill" key={t}>{t}</span>)}</div>}
          </>}
      </aside>
      <aside className="pside pdetails">
        {s && (
          <>
            <h3 className="sec">Study stats</h3>
            <ul className="kv">
              <li><span>Accuracy</span><b>{s.accuracy == null ? '—' : s.accuracy + '%'}</b></li>
              <li><span>Questions answered</span><b>{s.attempts.toLocaleString()}</b></li>
              <li><span>Time practised</span><b>{s.timeMinutes >= 60 ? `${Math.floor(s.timeMinutes / 60)}h ${s.timeMinutes % 60}m` : `${s.timeMinutes}m`}</b></li>
              <li><span>Notes written</span><b>{s.counts.notes}</b></li>
              <li><span>Bookmarked</span><b>{s.counts.bookmarks}</b></li>
              <li><span>To revise</span><b>{s.counts.toRevise}</b></li>
            </ul>
            <h3 className="sec">Subjects practised</h3>
            {(() => {
              const done = [...s.bySubject].filter((x) => x.solved > 0).sort((a, b) => b.solved - a.solved);
              return done.length === 0 ? <p className="muted">Solve a few questions to see this.</p> : (
                <More items={done} limit={5} noun="subjects">
                  {(vis) => <ul className="kv">{vis.map((x) => <li key={x.slug}><span className="pill">{x.name}</span><b>{x.solved} solved</b></li>)}</ul>}
                </More>
              );
            })()}
            <h3 className="sec">Skills</h3>
            <SkillGroup title="Strong" color="#6fbf8a" rows={s.skills.strong} />
            <SkillGroup title="Developing" color="#e8c27a" rows={s.skills.developing} />
            <SkillGroup title="Needs work" color="#e0746a" rows={s.skills.weak} />
            {!s.skills.strong.length && !s.skills.developing.length && !s.skills.weak.length && <p className="muted">Answer 3+ questions in a topic to see where you stand.</p>}
            <h3 className="sec">Account</h3>
            <ul className="kv">
              {user?.email && <li><span>Email</span><b className="kv-v">{user.email}{user.emailVerified ? '' : ' (unverified)'}</b></li>}
              {user?.mobile && <li><span>Mobile</span><b className="kv-v">+91 {user.mobile}</b></li>}
              <li><span>Sign-in</span><b>{[user?.hasPassword && 'Password', user?.google && 'Google'].filter(Boolean).join(' + ')}</b></li>
            </ul>
            <button className="btn" onClick={logout}>Sign out</button>
            <p className="legal-links muted"><Link to="/privacy">Privacy</Link> · <Link to="/terms">Terms</Link> · <Link to="/delete-account" className="danger-link">Delete account</Link></p>
            {/* on desktop the theme switch sits next to the logo in the sidebar */}
            <div className="only-mobile">
              <h3 className="sec">Appearance</h3>
              <div className="seg" role="group" aria-label="Theme">
                {(['dark', 'light'] as const).map((t) => <button key={t} className={theme === t ? 'on' : ''} onClick={() => setTheme(t)}>{t === 'dark' ? 'Dark' : 'Light'}</button>)}
              </div>
            </div>
          </>
        )}
      </aside>
      <main className="main pmain">
        <div className="top-cards">
          <div className="pcard solved">
            {s ? <Ring s={s} /> : <Loading />}
            <div className="sub-wrap">
              <More items={[...(s?.bySubject ?? [])].filter((x) => x.total > 0).sort((a, b) => b.solved - a.solved)} limit={4} noun="subjects">
                {(vis) => (
                  <div className="sub-tiles">
                    {vis.map((x) => <Link to={`/s/${x.slug}`} key={x.slug} className="tile"><span>{x.name}</span><b>{x.solved}<small>/{x.total.toLocaleString()}</small></b></Link>)}
                  </div>
                )}
              </More>
            </div>
          </div>
          <div className="pcard badges">
            {s ? (
              <>
                <Badge look={levelLook(s.level.name)} size={104} title={`Level: ${s.level.name}`} />
                <div className="lvl-name">{s.level.name}</div>
                <small className="muted">Level {Math.max(1, LEVEL_NAMES.indexOf(s.level.name) + 1)} of {LEVEL_NAMES.length}</small>
                {next
                  ? <small className="muted">{(next.at - s.solved).toLocaleString()} more solved to {next.name}</small>
                  : <small className="muted">Top level reached</small>}
                <ShareButton label="Share level" onClick={(e) => shareFrom(e, { kind: 'level', name: s.level.name, description: next ? `Level ${Math.max(1, LEVEL_NAMES.indexOf(s.level.name) + 1)} of ${LEVEL_NAMES.length}` : 'The top level' })} />
              </>
            ) : <Loading />}
          </div>
        </div>
        {s && earned.length > 0 && (
          <div className="pcard">
            <div className="heat-head">
              <span><b>Badges</b></span>
              <span className="muted"><b>{earned.length}</b> earned</span>
            </div>
            <div className="badge-grid">
              {earned.map((b) => (
                <div key={b.id} className="badge-item" title={b.description}>
                  <Badge look={badgeLook(b.id, b.name)} size={82} title={b.name} />
                  <b>{b.name}</b>
                  <small className="muted">{b.description}</small>
                  <ShareButton onClick={(e) => shareFrom(e, { kind: 'badge', name: b.name, description: b.description })} />
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="pcard">
          <div className="heat-head">
            <span><b>{a?.total ?? 0}</b> answers in the past year</span>
            <span className="muted">Active days: <b>{a?.activeDays ?? 0}</b> · Max streak: <b>{a?.maxStreak ?? 0}</b> · Current: <b>{a?.currentStreak ?? 0}</b></span>
          </div>
          {a && <Heatmap a={a} />}
        </div>
        <Recent />
      </main>
      {sharing && <BadgeShareSheet info={sharing} onClose={() => setSharing(null)} />}
      <NewBadgePopup summary={s} />
    </div>
  );
}
