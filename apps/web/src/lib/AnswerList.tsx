import { useState } from 'react';
import type { QuizFull } from '../types';
import { OptionBody } from './QView';
import { Review } from './Review';

const L = ['A', 'B', 'C', 'D', 'E'];

/** every question with your answer and the correct answer visible, and the full explanation one tap away */
export function AnswerList({ quiz }: { quiz: QuizFull }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <ul className="rv">
      {quiz.questions.map((x, i) => {
        const a = quiz.answers[String(x.id)];
        const right = !!a && a[1] === true;
        return (
          <li key={x.id} id={`q-${x.id}`}>
            <button className="rv-row" onClick={() => setOpen(open === x.id ? null : x.id)} aria-expanded={open === x.id}>
              <span className={a ? (right ? 'ok' : 'no') : 'skip'} aria-label={!a ? 'Skipped' : right ? 'Correct' : 'Wrong'}>{a ? (right ? '✓' : '✗') : '–'}</span>
              <span className="rt">
                <span>{i + 1}. {x.stem}</span>
                <span className="ansline">
                  {a
                    ? <span className={right ? 'okc' : 'noc'}>Your answer: <b>{L[a[0]]}</b> <span className="ot"><OptionBody q={x} i={a[0]} /></span></span>
                    : <span className="muted">Skipped</span>}
                  {x.answer != null && !right && <span className="okc">Correct: <b>{L[x.answer]}</b> <span className="ot"><OptionBody q={x} i={x.answer} /></span></span>}
                </span>
                <small>{[x.subjectName, x.topic].filter(Boolean).join(' · ')}</small>
              </span>
            </button>
            {open === x.id && <div className="nb-body"><Review q={x} yourAnswer={a ? a[0] : null} /></div>}
          </li>
        );
      })}
    </ul>
  );
}
