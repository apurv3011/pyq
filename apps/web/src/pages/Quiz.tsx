import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { OptionBody, Resolved, Stem } from '../lib/QView';
import { Review } from '../lib/Review';
import { Sources } from '../lib/Sources';
import { BookmarkButton } from '../lib/Bookmark';
import { ResultCharts } from '../lib/ResultCharts';
import { AnswerList } from '../lib/AnswerList';
import { withReplace } from '../lib/startQuiz';
import { useHideChrome } from '../lib/chrome';
import { BrandMark } from '../lib/Icons';
import { clock, mmss } from '../lib/time';
import { useAuth } from '../lib/auth';
import { ShareSheet } from '../lib/ShareSheet';
import { NewBadgePopup } from '../lib/BadgeShare';
import { quizCardImage } from '../lib/shareCards';
import type { AnswerFeedback, QuizFull, Summary } from '../types';
import { Loading } from '../lib/Shimmer';

const L = ['A', 'B', 'C', 'D', 'E'];

export default function QuizPage() {
  const id = Number(useParams().id);
  const nav = useNavigate();
  const [quiz, setQuiz] = useState<QuizFull | null>(null);
  const [err, setErr] = useState('');
  const [idx, setIdx] = useState(0);
  const [left, setLeft] = useState<number | null>(null);      // seconds left (exam)
  const offset = useRef(0);                                   // server clock - client clock, ms
  const started = useRef(Date.now());
  const closing = useRef(false);

  const isExam = quiz?.mode === 'exam';
  const live = quiz?.status === 'active';
  useHideChrome(!!isExam && !!live);

  const load = useCallback(async () => {
    const z = await api.quiz(id);
    offset.current = Date.parse(z.serverNow) - Date.now();
    setQuiz(z);
    return z;
  }, [id]);
  useEffect(() => {
    load().then((z) => {
      const first = z.questions.findIndex((q) => !(String(q.id) in z.answers));
      setIdx(first < 0 ? 0 : first);
    }).catch((e) => setErr(e.message));
  }, [load]);
  useEffect(() => { started.current = Date.now(); }, [idx]);

  const q = quiz?.questions[idx];
  const mine = q && quiz ? quiz.answers[String(q.id)] : undefined;

  // ---- exam countdown; the server also auto-submits, this just brings the results up
  useEffect(() => {
    if (!quiz || quiz.mode !== 'exam' || quiz.status !== 'active' || !quiz.endsAt) { setLeft(null); return; }
    const end = Date.parse(quiz.endsAt);
    const tick = () => {
      const s = (end - (Date.now() + offset.current)) / 1000;
      setLeft(Math.max(0, s));
      if (s <= 0 && !closing.current) {
        closing.current = true;
        api.finishQuiz(quiz.id).catch(() => { }).then(() => load()).catch(() => { });
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [quiz?.id, quiz?.status, quiz?.endsAt, quiz?.mode, load]);

  const choose = useCallback(async (i: number) => {
    if (!quiz || !q || quiz.status !== 'active' || i >= q.options.length) return;
    if (quiz.mode === 'practice' && mine) return;
    try {
      const f: AnswerFeedback = await api.answerQuiz(quiz.id, q.id, i, Date.now() - started.current);
      setQuiz((cur) => cur && ({
        ...cur, answered: f.answered,
        answers: { ...cur.answers, [q.id]: [i, f.pending ? null : f.isCorrect ?? null] },
        questions: f.pending ? cur.questions : cur.questions.map((x) => (x.id === q.id
          ? { ...x, answer: f.answer ?? null, accepted: f.accepted ?? [], explanation: f.explanation ?? null, notes: f.notes ?? [], hidden: false } : x)),
      }));
    } catch (e) {
      if (String((e as Error).message).includes('time is up')) load().catch(() => { }); else setErr((e as Error).message);
    }
  }, [quiz, q, mine, load]);

  const go = useCallback((d: number) => setIdx((i) => Math.max(0, Math.min((quiz?.questions.length ?? 1) - 1, i + d))), [quiz]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
      if (/^[1-5]$/.test(e.key)) choose(Number(e.key) - 1);
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [choose, go]);

  const finish = async () => {
    if (!quiz) return;
    const open = quiz.total - quiz.answered;
    const msg = open > 0
      ? `${open} unanswered question${open === 1 ? '' : 's'} will be added to your Mistakes Notebook as skipped. ${isExam ? 'Submit' : 'Finish'} now?`
      : `${isExam ? 'Submit your exam' : 'Finish this quiz'}?`;
    if (!window.confirm(msg)) return;
    closing.current = true;
    await api.finishQuiz(quiz.id);
    await load();
  };
  const smart = async () => {
    try { const r = await withReplace((replace) => api.smartQuiz(replace)); if (r) nav(`/quiz/${r.id}`); }
    catch (e) { setErr((e as Error).message); }
  };

  if (err) return <p className="err">{err} <Link to="/">Back to Overview</Link></p>;
  if (!quiz || !q) return <Loading text="Loading quiz…" />;

  // =========================================================== results
  if (quiz.status !== 'active') return <Results quiz={quiz} smart={smart} />;

  // =========================================================== exam (full screen)
  if (isExam) {
    const done = quiz.answered, total = quiz.total;
    const short = q.options.every((o) => o.length <= 28) && !q.payload.op;
    const sel = mine?.[0];
    return (
      <div className="exam">
        <div className="exam-head">
          <span className="brand"><BrandMark /><span className="brand-name">QuestionHour</span></span>
          <span className="muted exam-title">{quiz.title}{quiz.negative ? ' · negative marking' : ''}</span>
          <Link to="/" className="btn small" title="Your timer keeps running">Leave (timer keeps running)</Link>
        </div>
        <div className="dcard exam-card">
          <div className="exam-bar">
            <div className="timer"><small>Time remaining</small><b className={left != null && left < 60 ? 'low' : ''}>{left == null ? '– – : – – : – –' : clock(left)}</b></div>
            <button className="btn light" onClick={finish}>Submit</button>
          </div>
          <div className="exam-body">
            <div className="exam-q">
              <div className="exam-meta"><span className="muted">Question {idx + 1} of {total}{q.topic ? ` · ${q.topic}` : ''}</span><BookmarkButton q={q} /></div>
              <Stem q={q} />
              <div className={'exam-opts' + (short ? ' grid2' : '')}>
                {q.options.map((o, i) => (
                  <div key={i} className={'opt exam-opt' + (sel === i ? ' picked' : '')} onClick={() => choose(i)} role="button" tabIndex={0}
                    onKeyDown={(e) => (e.key === 'Enter' ? choose(i) : undefined)}>
                    <span className="tag">{L[i]}</span><span className="otext"><OptionBody q={q} i={i} /></span>
                  </div>
                ))}
              </div>
            </div>
            <div className="exam-ring">
              <div className="xring" style={{ ['--p' as string]: `${(100 * done) / total}%` }}><div><b>{done}/{total}</b><small>answered</small></div></div>
            </div>
          </div>
          <div className="pager">
            <button className="btn small" disabled={idx === 0} onClick={() => go(-1)}>Prev</button>
            {quiz.questions.map((x, i) => (
              <button key={x.id} className={'pg' + (i === idx ? ' cur' : '') + (String(x.id) in quiz.answers ? ' done' : '')} onClick={() => setIdx(i)} aria-label={`Question ${i + 1}`}>{i + 1}</button>
            ))}
            <button className="btn small" disabled={idx >= total - 1} onClick={() => go(1)}>Next</button>
          </div>
        </div>
        <p className="muted center exam-help">Keys: 1–4 choose · ← → move. Answers are checked when you submit; you can change them until then.</p>
      </div>
    );
  }

  // =========================================================== practice
  const ok = new Set([...(q.answer != null ? [q.answer] : []), ...q.accepted]);
  return (
    <>
      <div className="p-top">
        <Link to="/" className="back">← Overview</Link>
        <span className="muted">{quiz.title} · {quiz.answered} of {quiz.total} answered</span>
      </div>
      <div className="q-progress" aria-hidden><i style={{ width: `${(100 * quiz.answered) / Math.max(1, quiz.total)}%` }} /></div>
      <div className="qnav">
        {quiz.questions.map((x, i) => {
          const a = quiz.answers[String(x.id)];
          return <button key={x.id} className={(i === idx ? 'cur ' : '') + (a ? (a[1] ? 'ok' : 'no') : '')} onClick={() => setIdx(i)} aria-label={`Question ${i + 1}`}>{i + 1}</button>;
        })}
      </div>
      <div className="q-card">
        <div className="qmeta"><Sources sources={q.sources} /><BookmarkButton q={q} /></div>
        <Stem q={q} />
        <div className="options">
          {q.options.map((o, i) => {
            let cls = 'opt';
            if (mine) cls += ok.has(i) ? ' correct' : mine[0] === i ? ' incorrect' : ' dim';
            return (
              <div key={i} className={cls} onClick={() => choose(i)} role="button" tabIndex={0}>
                <span className="tag">{L[i]}</span><span className="otext"><OptionBody q={q} i={i} /></span>
              </div>
            );
          })}
        </div>
        {mine && (
          <div className="reveal">
            <p className="ans">{mine[1] ? <b>Correct.</b> : <>Not quite. The answer is <b>{q.answer == null ? '—' : L[q.answer]}</b>.</>}</p>
            <Resolved q={q} />
            {q.explanation && <p className="expl">{q.explanation}</p>}
          </div>
        )}
      </div>
      <div className="p-nav">
        <button className="btn" disabled={idx === 0} onClick={() => go(-1)}>← Previous</button>
        <button className="btn primary" disabled={idx >= quiz.total - 1} onClick={() => go(1)}>{mine ? 'Next →' : 'Skip →'}</button>
        <button className="btn ghost" onClick={finish}>Finish</button>
      </div>
      <p className="muted center q-keys">1–4 answer · ← → move · unanswered questions go to your notebook when you finish</p>
    </>
  );
}

function Results({ quiz, smart }: { quiz: QuizFull; smart: () => void }) {
  const r = quiz.result;
  const exam = quiz.mode === 'exam';
  const fix = r ? r.wrong + r.skipped : 0;
  const { user } = useAuth();
  const [sharing, setSharing] = useState(false);
  const done = quiz.status === 'finished' && !!r;
  const [summary, setSummary] = useState<Summary | null>(null);
  useEffect(() => { if (done) api.summary().then(setSummary, () => {}); }, [done]);
  const subjects = [...new Set(quiz.questions.map((q) => q.subject).filter(Boolean))];
  const shareUrl = window.location.origin + (subjects.length === 1 ? `/pyq/${subjects[0]}` : '/');
  const shareText = r ? `I scored ${r.correct}/${r.total} (${r.accuracy}%) on "${quiz.title}", previous-year questions on QuestionHour. Can you beat it?` : '';
  return (
    <>
      <p><Link to="/" className="back">← Overview</Link></p>
      <h2 className="h2">{quiz.status === 'discarded' ? 'This quiz was discarded' : exam ? 'Exam submitted' : 'Quiz complete'}</h2>
      {r && exam && r.marks != null && (
        <p className="muted">Exam mode · {mmss(r.timeUsedSec ?? 0)} of {mmss(r.timeLimitSec ?? 0)} used · Marks: {r.negative ? `${r.correct}×2 − ${r.wrong}×0.66` : `${r.correct}×2`} = <b>{r.marks}</b> of {r.maxMarks}</p>
      )}
      {r && (
        <div className="res">
          <div className="res-score"><b>{r.correct}</b><span>/{r.total}</span><em>{r.accuracy}%</em></div>
          <ul className="res-kv"><li><b className="okc">{r.correct}</b> correct</li><li><b className="noc">{r.wrong}</b> wrong</li><li><b>{r.skipped}</b> skipped</li></ul>
        </div>
      )}
      <div className="row res-actions">
        <Link className="btn light" to="/">Back to Overview</Link>
        {done && <button className="btn primary" onClick={() => setSharing(true)}>Share result</button>}
        {quiz.challengeId
          ? <Link className="btn primary" to={`/challenge/${quiz.challengeId}`}>See challenge results</Link>
          : quiz.status === 'finished' && <Link className="btn" to={`/friends?tab=challenges&quiz=${quiz.id}`}>Challenge a friend</Link>}
        {fix > 0 && <Link className="btn" to="/notebook">Open Notebook ({fix})</Link>}
        {fix > 0 && <button className="btn" onClick={smart}>Smart Quiz</button>}
      </div>
      <ResultCharts quiz={quiz} />
      <h3 className="h3">Your answers</h3>
      <p className="muted">Your answer and the correct answer for every question. Tap a question for the explanation, the papers it appeared in, and to bookmark it.</p>
      <AnswerList quiz={quiz} />
      {sharing && r && (
        <ShareSheet
          heading="Share your result"
          make={() => quizCardImage({ name: user?.name ?? '', title: quiz.title, correct: r.correct, total: r.total, accuracy: r.accuracy, marks: r.marks, maxMarks: r.maxMarks, exam })}
          text={shareText} url={shareUrl} fileName={`questionhour-result-${quiz.id}.png`}
          onClose={() => setSharing(false)}
        />
      )}
      <NewBadgePopup summary={summary} />
    </>
  );
}

