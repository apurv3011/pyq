import type { Question } from '../types';
import { OptionBody, Resolved, Stem } from './QView';
import { Sources } from './Sources';
import { BookmarkButton } from './Bookmark';

const L = ['A', 'B', 'C', 'D', 'E'];

/** a question with its answer, your answer marked, and the explanation */
export function Review({ q, yourAnswer }: { q: Question; yourAnswer: number | null }) {
  const ok = new Set([...(q.answer != null ? [q.answer] : []), ...q.accepted]);
  return (
    <div className="review">
      <div className="qmeta"><Sources sources={q.sources} /><BookmarkButton q={q} /></div>
      <Stem q={q} />
      <div className="options">
        {q.options.map((o, i) => (
          <div key={i} className={'opt ' + (ok.has(i) ? 'correct' : yourAnswer === i ? 'incorrect' : 'dim')}>
            <span className="tag">{L[i]}</span>
            <span className="otext"><OptionBody q={{ ...q, options: q.options }} i={i} />
              {yourAnswer === i && <em className={'you' + (ok.has(i) ? ' right' : '')}> · your answer</em>}</span>
          </div>
        ))}
      </div>
      {q.answer == null
        ? <p className="muted">The source paper gives no official answer for this question.</p>
        : <p className="ans">Correct answer: <b>{L[q.answer]}</b></p>}
      <Resolved q={q} />
      {q.explanation && <p className="expl">{q.explanation}</p>}
    </div>
  );
}
