import type { Paper, PaperQuestion, Question } from '../types';
import { OptionBody, Stem } from './QView';

const LETTERS = ['a', 'b', 'c', 'd', 'e'];
export const SECONDS_PER_Q = 72;   // UPSC Prelims pace: 100 questions in 120 minutes

/** Stem and OptionBody take a full Question; the paper has none of the answer fields, so they are filled with blanks */
const asQuestion = (p: PaperQuestion): Question => ({
  ...p, topicId: null, answer: null, accepted: [], explanation: null, notes: [], quality: 'ok', bookmarked: false, sources: [],
});

function list(names: string[], max = 6) {
  return names.length > max ? `${names.slice(0, max).join(', ')} +${names.length - max} more` : names.join(', ');
}

/** Questions and options only. Two columns on A4; each question stays whole inside its column. */
export function PaperSheet({ paper }: { paper: Paper }) {
  const minutes = Math.round((paper.total * SECONDS_PER_Q) / 60);
  const date = new Date(paper.generatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <article className="paper-sheet" id="paper-sheet">
      <header className="paper-head">
        <h1>{paper.title}</h1>
        <p className="paper-meta">
          <span>{paper.total} questions</span><span>Suggested time: {minutes} min</span><span>{date}</span>
        </p>
        {paper.subjects.length > 0 && <p className="paper-sub">Subjects: {list(paper.subjects)}</p>}
        {paper.topics.length > 0 && <p className="paper-sub">Topics: {list(paper.topics)}</p>}
      </header>
      <ol className="paper-cols">
        {paper.questions.map((p, n) => {
          const q = asQuestion(p);
          return (
            <li className="pq" key={p.id}>
              <span className="pq-n">{n + 1}.</span>
              <div className="pq-body">
                <Stem q={q} />
                <ol className="pq-opts">
                  {p.options.map((_, i) => (
                    <li key={i}><span className="pq-l">({LETTERS[i]})</span><span className="pq-t"><OptionBody q={q} i={i} /></span></li>
                  ))}
                </ol>
              </div>
            </li>
          );
        })}
      </ol>
    </article>
  );
}
