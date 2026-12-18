import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Brand } from '../lib/Brand';
import { Icon } from '../lib/Icons';
import { Badge, badgeLook } from '../lib/Badge';
import { useTheme } from '../lib/theme';
import '../landing.css';

/** the public home page: what logged-out visitors (and search engines) see at "/" */

const FEATURES: [string, string, string][] = [
  ['practice', 'Topic-wise practice', 'Every question is filed under its subject and topic. Work through Polity, History or any topic at your own pace.'],
  ['quiz', 'Timed quizzes', 'Sit a real exam-style test against the clock, then review every answer with its explanation.'],
  ['notebook', 'Mistakes notebook', 'Every question you get wrong is saved. Smart Quiz brings them back until you get them right.'],
  ['heatmap', 'Memory heatmap', 'See which topics you are strong in and which are fading, at a glance.'],
  ['paper', 'Printable papers', 'Make a PDF question paper from any topics you choose, for practice on paper.'],
  ['forum', 'Discussion forum', 'Ask doubts, discuss tricky answers and learn with other aspirants.'],
];
const SUBJECTS = ['Polity & Governance', 'History', 'Geography', 'Economy', 'Environment & Ecology', 'General Science', 'Current Events', 'Mental Ability', 'Uttar Pradesh Special', 'Bihar Special'];
const STEPS: [string, string][] = [
  ['Create a free account', 'Sign up with your email or Google in under a minute.'],
  ['Pick your exam and subjects', 'Practise UPPCS, BPSC or any subject across all exams.'],
  ['Practise and revise', 'Answer, read explanations, and let the app bring your mistakes back.'],
];

function ThemeToggle() {
  const [t, set] = useTheme();
  return (
    <button className="theme-btn icon" onClick={() => set(t === 'dark' ? 'light' : 'dark')} aria-label={t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
      <Icon name={t === 'dark' ? 'sun' : 'moon'} size={18} />
    </button>
  );
}

/** a sample question that can be answered right here, to show what practice feels like */
function SampleQuestion() {
  const [pick, setPick] = useState<number | null>(null);
  const opts = ['Article 270', 'Article 280', 'Article 112', 'Article 324'];
  const right = 1;
  return (
    <div className="ld-q" aria-label="Try a sample question">
      <span className="ld-q-tag">Polity · Try a sample question</span>
      <p className="ld-q-stem">Which Article of the Constitution provides for the Finance Commission?</p>
      {opts.map((o, i) => {
        const state = pick == null ? '' : i === right ? ' ok' : i === pick ? ' no' : ' dim';
        return (
          <button key={o} className={'ld-q-opt' + state} disabled={pick != null} onClick={() => setPick(i)}>
            <b>{pick != null && i === right ? '✓' : pick === i ? '✗' : 'ABCD'[i]}</b>{o}
          </button>
        );
      })}
      {pick != null && (
        <p className="ld-q-exp">
          {pick === right ? 'Correct! ' : 'Not quite. '}Article 280 provides for a Finance Commission, set up by the President every five years.
          {' '}<Link to="/signup">Practise more like this →</Link>
        </p>
      )}
    </div>
  );
}

export default function Landing() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    document.title = 'QuestionHour – Free UPPCS, BPSC & State PCS previous-year questions';
    let live = true;
    fetch('/api/health').then((r) => r.json()).then((j) => live && typeof j.questions === 'number' && j.questions > 0 && setCount(j.questions)).catch(() => {});
    return () => { live = false; };
  }, []);
  const qs = count ? count.toLocaleString('en-IN') : 'Thousands of';

  return (
    <div className="ld">
      <header className="ld-nav">
        <Brand />
        <nav>
          <ThemeToggle />
          <Link className="m-btn ghost" to="/login">Log in</Link>
          <Link className="m-btn" to="/signup">Sign up free</Link>
        </nav>
      </header>

      <main>
        <section className="ld-hero">
          <div className="ld-hero-text">
            <span className="ld-eyebrow">UPPCS · BPSC · State PCS</span>
            <h1>Every previous-year question. <em>One place</em> to practise.</h1>
            <p className="ld-lead">
              {qs} real exam questions, sorted by subject and topic, with answers and explanations.
              Practise, take timed quizzes, and keep revising your mistakes until you get them right.
            </p>
            <div className="ld-cta">
              <Link className="m-btn ld-big" to="/signup">Start practising — it’s free</Link>
              <Link className="m-btn ghost ld-big" to="/login">I have an account</Link>
            </div>
            <ul className="ld-stats">
              <li><b>{count ? count.toLocaleString('en-IN') : '20,000+'}</b><span>questions</span></li>
              <li><b>{SUBJECTS.length}</b><span>subjects</span></li>
              <li><b>₹0</b><span>free to use</span></li>
            </ul>
          </div>
          <SampleQuestion />
        </section>

        <section className="ld-sec">
          <h2>Everything you need to practise PYQs</h2>
          <div className="ld-feats">
            {FEATURES.map(([icon, title, text]) => (
              <div key={title} className="ld-feat">
                <span className="m-ico"><Icon name={icon} size={20} /></span>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="ld-sec">
          <h2>Subjects covered</h2>
          <div className="ld-subjects">{SUBJECTS.map((s) => <span key={s}>{s}</span>)}</div>
          <p className="ld-note">Plus a Resources section with the standard books, NCERTs and official sources for each subject.</p>
        </section>

        <section className="ld-sec ld-split">
          <div>
            <h2>Stay motivated</h2>
            <p>Earn badges for streaks and milestones, level up as you solve more, and watch your accuracy grow on your profile.</p>
          </div>
          <div className="ld-badges" aria-hidden="true">
            {['first-step', 'streak-7', 'century', 'thousand'].map((id) => <Badge key={id} look={badgeLook(id)} size={92} />)}
          </div>
        </section>

        <section className="ld-sec">
          <h2>How it works</h2>
          <ol className="ld-steps">
            {STEPS.map(([t, d], i) => <li key={t}><b className="ld-n">{i + 1}</b><div><h3>{t}</h3><p>{d}</p></div></li>)}
          </ol>
        </section>

        <section className="ld-final">
          <h2>Your next mark is one question away.</h2>
          <Link className="m-btn ld-big" to="/signup">Create your free account</Link>
        </section>
      </main>

      <footer className="ld-foot">
        <Brand />
        <span className="muted">Previous-year questions for UPPCS, BPSC and other State PCS exams.</span>
        <nav><Link to="/login">Log in</Link><Link to="/signup">Sign up</Link></nav>
      </footer>
    </div>
  );
}
