import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { Icon } from '../lib/Icons';
import { ago } from '../lib/time';

const ACTIONS = [
  { key: 'quiz', color: '#f59e0b', icon: 'quiz' },
  { key: 'smart', color: '#8b5cf6', icon: 'smart' },
  { key: 'notebook', color: '#10b981', icon: 'notebook' },
  { key: 'heatmap', color: '#6366f1', icon: 'heatmap' },
] as const;

export default function Home() {
  const [rev, setRev] = useState(0);
  const [subject, setSubject] = useState('');
  const subjects = useAsync(() => api.subjects(), []);
  const d = useAsync(() => api.home(subject), [rev, subject]);
  const nav = useNavigate();
  if (d.error) return <p className="err">Could not load: {d.error}</p>;
  if (!d.data) return <p className="muted">Loading…</p>;
  const h = d.data;
  const qs = subject ? `?subject=${subject}` : '';
  const max = Math.max(1, ...h.daily.map((x) => x.count));

  const discard = async () => {
    if (!h.active || !window.confirm('Discard this quiz? Answers you already gave stay in your history.')) return;
    await api.discardQuiz(h.active.id); setRev((x) => x + 1);
  };
  const card: Record<string, { title: string; sub: string; to: string; off?: boolean }> = {
    quiz: { title: 'Take Quiz', sub: `${h.take.available.toLocaleString()} questions`, to: `/quiz/new${qs}` },
    smart: h.smart.queued
      ? { title: 'Smart Quiz', sub: `${h.smart.queued.toLocaleString()} queued, most-missed first`, to: '/quiz/smart' }
      : { title: 'Smart Quiz', sub: 'Unlocks after your first mistake', to: '/quiz/smart', off: true },
    notebook: { title: 'Notebook', sub: `${h.notebook.count.toLocaleString()} question${h.notebook.count === 1 ? '' : 's'} to fix`, to: '/notebook' },
    heatmap: { title: 'Memory Heatmap', sub: h.heatmap.weak ? `${h.heatmap.weak} weak topic${h.heatmap.weak === 1 ? '' : 's'} to revise` : 'No weak topics yet', to: '/heatmap' },
  };

  return (
    <>
      <div className="dtop">
        <div><small className="muted">Hello, {h.name}</small><h2>Welcome back</h2></div>
        <select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject filter">
          <option value="">All subjects</option>
          {subjects.data?.filter((s) => s.count > 0).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
        </select>
        <span className="dchip" title="Consecutive days you practised">🔥 {h.streak} day{h.streak === 1 ? '' : 's'}</span>
        <Link to="/profile" className="dchip avatar-chip" aria-label="Profile">{h.name[0]?.toUpperCase()}</Link>
      </div>

      {h.active && (
        <div className="resume">
          <div>
            <div className="resume-t">{h.active.mode === 'exam' ? 'Exam in progress' : 'Quiz in progress'}</div>
            <div className="muted">{h.active.title} · {h.active.answered} of {h.active.total} answered{h.active.mode === 'exam' ? ' · timer is running' : ''}</div>
          </div>
          <button className="btn" onClick={discard}>Discard</button>
          <Link className="btn light" to={`/quiz/${h.active.id}`}>Resume</Link>
        </div>
      )}

      <div className="qa-grid">
        {ACTIONS.map((a) => {
          const c = card[a.key];
          return (
            <Link key={a.key} to={c.to} className={'dcard qa-card' + (c.off ? ' dim' : '')}
              onClick={c.off ? (e) => { e.preventDefault(); nav('/quiz/smart'); } : undefined}>
              <span className="qa-ico" style={{ background: a.color }}><Icon name={a.icon} size={20} /></span>
              <b>{c.title}</b><small>{c.sub}</small>
            </Link>
          );
        })}
      </div>

      <Link to="/paper" className="dcard paper-link">
        <span className="qa-ico" style={{ background: '#0ea5e9' }}><Icon name="paper" size={20} /></span>
        <span><b>Question Paper</b><small>Pick subjects and topics, set the number of questions, and download a printable PDF</small></span>
      </Link>

      <div className="drow2">
        <div className="dcard">
          <div className="dhead"><b>Daily Output</b><small className="muted">Last 7 days · questions answered</small></div>
          <div className="bars7">
            {h.daily.map((x) => (
              <div key={x.date} className={x.today ? 'on' : ''} title={`${x.count} answered, ${x.correct} correct`}>
                <em>{x.count || ''}</em><i style={{ height: `${Math.max(x.count ? 8 : 4, (x.count / max) * 100)}%` }} /><span>{x.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="dcard">
          <div className="dhead"><b>Focus next</b></div>
          <small className="muted">Your weakest topics. Tap to quiz.</small>
          {h.focus.length === 0 && <p className="empty small">Answer 3 or more questions in a topic and your weak spots show up here.</p>}
          {h.focus.map((f) => (
            <Link key={f.topicId} to={`/quiz/new?subject=${f.subject}&topic=${f.topicId}`} className="focus-row">
              <span>{f.name}</span><span className="fbar"><i style={{ width: `${f.accuracy}%` }} /></span><b>{f.accuracy}%</b>
            </Link>
          ))}
        </div>
      </div>

      <div className="stat3">
        <div className="dcard"><small className="muted">Solved</small><b>{h.stats.solved.toLocaleString()}<em> /{h.stats.total.toLocaleString()}</em></b></div>
        <div className="dcard"><small className="muted">Accuracy</small><b>{h.stats.accuracy == null ? '—' : `${h.stats.accuracy}%`}</b></div>
        <div className="dcard"><small className="muted">Answered today</small><b>{h.stats.answeredToday}</b></div>
      </div>

      <h3 className="dsec">Recent activity</h3>
      {h.recent.length === 0 && <p className="muted">Your finished quizzes show up here.</p>}
      <div className="recent4">
        {h.recent.map((r) => (
          <Link key={r.id} to={`/quiz/${r.id}`} className="dcard">
            <small className="muted">{ago(r.at)}</small>
            <b>{r.title}</b>
            <span className="muted">{r.correct} of {r.total} correct{r.marks != null ? ` · ${r.marks} marks` : ''}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
