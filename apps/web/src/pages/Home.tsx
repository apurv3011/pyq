import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { Icon } from '../lib/Icons';
import { ago } from '../lib/time';

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
const plural = (n: number, w: string) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;

export default function Home() {
  const [rev, setRev] = useState(0);
  const [subject, setSubject] = useState('');
  const subjects = useAsync(() => api.subjects(), []);
  const d = useAsync(() => api.home(subject), [rev, subject]);
  if (d.error) return <p className="err">Could not load: {d.error}</p>;
  if (!d.data) return <p className="muted">Loading…</p>;
  const h = d.data;
  const qs = subject ? `?subject=${subject}` : '';
  const max = Math.max(1, ...h.daily.map((x) => x.count));
  const week = h.daily.reduce((a, x) => a + x.count, 0);

  const discard = async () => {
    if (!h.active || !window.confirm('Discard this quiz? Answers you already gave stay in your history.')) return;
    await api.discardQuiz(h.active.id); setRev((x) => x + 1);
  };

  const tools = [
    { to: '/notebook', icon: 'notebook', title: 'Notebook', sub: h.notebook.count ? `${plural(h.notebook.count, 'question')} to fix` : 'Nothing to fix yet' },
    { to: '/heatmap', icon: 'heatmap', title: 'Memory Heatmap', sub: h.heatmap.weak ? `${plural(h.heatmap.weak, 'weak topic')} to revise` : 'No weak topics yet' },
    { to: '/paper', icon: 'paper', title: 'Question Paper', sub: 'Printable PDF from any subjects and topics' },
  ] as const;

  return (
    <div className="m-home">
      <header className="m-head">
        <div>
          <h1>{greeting()}, {h.name.split(' ')[0]}</h1>
          <p className="muted">
            {h.streak > 0 ? `${h.streak}-day streak` : 'Start a streak today'}
            {' · '}{h.stats.answeredToday} answered today
          </p>
        </div>
        <select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject filter">
          <option value="">All subjects</option>
          {subjects.data?.filter((s) => s.count > 0).map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
        </select>
      </header>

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

      <section className="m-hero">
        <div>
          <h2>{h.take.available.toLocaleString()} questions ready</h2>
          <p className="muted">Choose subjects, exams and years, or let Smart Quiz bring back what you missed.</p>
        </div>
        <div className="m-hero-act">
          {h.smart.queued > 0
            ? <Link className="m-btn ghost" to="/quiz/new?type=smart">Smart Quiz <small>{h.smart.queued}</small></Link>
            : <span className="m-btn ghost off" title="Unlocks after your first mistake">Smart Quiz</span>}
          <Link className="m-btn" to={`/quiz/new${qs}`}>Take a quiz →</Link>
        </div>
      </section>

      <section className="m-stats">
        <div><span className="muted">Solved</span><b>{h.stats.solved.toLocaleString()}</b><small className="muted">of {h.stats.total.toLocaleString()}</small></div>
        <div><span className="muted">Accuracy</span><b>{h.stats.accuracy == null ? '—' : `${h.stats.accuracy}%`}</b><small className="muted">latest answers</small></div>
        <div><span className="muted">This week</span><b>{week.toLocaleString()}</b><small className="muted">answered</small></div>
        <div><span className="muted">Streak</span><b>{h.streak}</b><small className="muted">{h.streak === 1 ? 'day' : 'days'}</small></div>
      </section>

      <div className="m-grid">
        <section className="m-panel">
          <h3>Last 7 days</h3>
          <div className="m-bars">
            {h.daily.map((x) => (
              <div key={x.date} className={x.today ? 'on' : ''} title={`${x.count} answered, ${x.correct} correct`}>
                <i style={{ height: `${x.count ? Math.max(6, (x.count / max) * 100) : 0}%` }} />
                <span>{x.label.slice(0, 1)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="m-panel">
          <h3>Focus next</h3>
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

        <section className="m-panel">
          <h3>Recent</h3>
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

        <section className="m-panel">
          <h3>Tools</h3>
          {tools.map((t) => (
            <Link key={t.to} to={t.to} className="m-row m-tool">
              <span className="m-ico"><Icon name={t.icon} size={16} /></span>
              <span className="m-row-t">{t.title}<small className="muted">{t.sub}</small></span>
              <span className="muted">›</span>
            </Link>
          ))}
        </section>
      </div>
    </div>
  );
}
