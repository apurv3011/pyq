import { useMemo, useState } from 'react';
import type { QuizFull } from '../types';

type Row = { key: string; label: string; correct: number; wrong: number; skipped: number };
const pct = (n: number, d: number) => (d ? Math.round((100 * n) / d) : 0);

function tally(quiz: QuizFull, by: 'subject' | 'topic'): Row[] {
  const m = new Map<string, Row>();
  for (const q of quiz.questions) {
    const label = (by === 'subject' ? q.subjectName ?? q.subject : q.topic ?? 'Other') || 'Other';
    const r = m.get(label) ?? { key: label, label, correct: 0, wrong: 0, skipped: 0 };
    const a = quiz.answers[String(q.id)];
    if (!a) r.skipped++; else if (a[1]) r.correct++; else r.wrong++;
    m.set(label, r);
  }
  // weakest first, so the screen reads as a to-do list
  return [...m.values()].sort((a, b) => pct(a.correct, a.correct + a.wrong + a.skipped) - pct(b.correct, b.correct + b.wrong + b.skipped) || b.wrong - a.wrong);
}

function Donut({ correct, wrong, skipped }: { correct: number; wrong: number; skipped: number }) {
  const total = correct + wrong + skipped || 1;
  const segs = [
    { n: correct, c: 'var(--good)', l: 'Correct' },
    { n: wrong, c: 'var(--bad)', l: 'Wrong' },
    { n: skipped, c: 'var(--ink-soft)', l: 'Skipped' },
  ];
  let used = 0;
  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 42 42" className="donut" role="img" aria-label={`${correct} correct, ${wrong} wrong, ${skipped} skipped`}>
        <circle cx="21" cy="21" r="15.9155" fill="none" stroke="var(--surface-soft-strong)" strokeWidth="6" />
        {segs.filter((s) => s.n > 0).map((s) => {
          const p = (100 * s.n) / total, off = 25 - used; used += p;
          return <circle key={s.l} cx="21" cy="21" r="15.9155" fill="none" stroke={s.c} strokeWidth="6" strokeDasharray={`${p} ${100 - p}`} strokeDashoffset={off} />;
        })}
        <text x="21" y="22.5" textAnchor="middle" className="donut-t">{pct(correct, total)}%</text>
      </svg>
      <ul className="legend">
        {segs.map((s) => <li key={s.l}><i style={{ background: s.c }} />{s.l}<b>{s.n}</b><small>{pct(s.n, total)}%</small></li>)}
      </ul>
    </div>
  );
}

export function ResultCharts({ quiz }: { quiz: QuizFull }) {
  const subjects = useMemo(() => new Set(quiz.questions.map((q) => q.subject)).size, [quiz]);
  const [by, setBy] = useState<'subject' | 'topic'>(subjects > 1 ? 'subject' : 'topic');
  const rows = useMemo(() => tally(quiz, by), [quiz, by]);
  const totals = rows.reduce((a, r) => ({ correct: a.correct + r.correct, wrong: a.wrong + r.wrong, skipped: a.skipped + r.skipped }), { correct: 0, wrong: 0, skipped: 0 });
  return (
    <div className="charts">
      <div className="dcard chart">
        <h3>Overall</h3>
        <Donut {...totals} />
      </div>
      <div className="dcard chart wide">
        <div className="chart-head">
          <h3>Where you did well and where you did not</h3>
          {subjects > 1 && (
            <div className="seg" role="group" aria-label="Group by">
              {(['subject', 'topic'] as const).map((k) => <button key={k} className={by === k ? 'on' : ''} onClick={() => setBy(k)}>{k === 'subject' ? 'By subject' : 'By topic'}</button>)}
            </div>
          )}
        </div>
        <ul className="hbars">
          {rows.map((r) => {
            const n = r.correct + r.wrong + r.skipped;
            return (
              <li key={r.key}>
                <span className="hl" title={r.label}>{r.label}</span>
                <span className="hb" role="img" aria-label={`${r.correct} correct, ${r.wrong} wrong, ${r.skipped} skipped`}>
                  {r.correct > 0 && <i className="g" style={{ width: `${pct(r.correct, n)}%` }}>{r.correct}</i>}
                  {r.wrong > 0 && <i className="r" style={{ width: `${pct(r.wrong, n)}%` }}>{r.wrong}</i>}
                  {r.skipped > 0 && <i className="s" style={{ width: `${pct(r.skipped, n)}%` }}>{r.skipped}</i>}
                </span>
                <b className="hv">{pct(r.correct, n)}%</b>
              </li>
            );
          })}
        </ul>
        <p className="muted chart-note">Bars show correct, wrong and skipped questions in each {by}. Weakest first.</p>
      </div>
      <div className="dcard chart full">
        <h3>Question by question</h3>
        <div className="strip">
          {quiz.questions.map((q, i) => {
            const a = quiz.answers[String(q.id)];
            const st = !a ? 's' : a[1] ? 'g' : 'r';
            return <a key={q.id} href={`#q-${q.id}`} className={'sq ' + st} title={`Question ${i + 1}: ${!a ? 'skipped' : a[1] ? 'correct' : 'wrong'}`}>{i + 1}<small>{!a ? '–' : a[1] ? '✓' : '✗'}</small></a>;
          })}
        </div>
      </div>
    </div>
  );
}
