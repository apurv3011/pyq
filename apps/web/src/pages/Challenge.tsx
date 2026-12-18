import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { ago } from '../lib/time';
import { PlayerRow, statusText, usePlay } from './Friends';
import { Loading } from '../lib/Shimmer';

/** one challenge: who's in, who finished, and the ranking once you have finished yours */
export default function ChallengePage() {
  const id = Number(useParams().id);
  const c = useAsync(() => api.challenges.get(id), [id]);
  const play = usePlay();
  if (c.error) return <div className="f-page"><Link to="/friends?tab=challenges" className="back">← Challenges</Link><p className="err">{c.error}</p></div>;
  if (!c.data) return <Loading />;
  const ch = c.data;
  // finished people first by rank, then the rest
  const players = [...ch.players].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || +(b.status === 'finished') - +(a.status === 'finished'));
  const hiddenOnes = ch.players.some((p) => p.status === 'finished' && p.marks === undefined);
  return (
    <div className="f-page fr-page">
      <Link to="/friends?tab=challenges" className="back">← Challenges</Link>
      <header className="fr-head">
        <h1>{ch.title}</h1>
        <p className="muted">{ch.mine ? 'You sent this' : `From @${ch.from.username}`} · {ago(ch.createdAt)} · timed exam{ch.negative ? ' · negative marking' : ''}</p>
      </header>
      <section className="m-panel fr-me">
        <b>{statusText(ch)}</b>
        {ch.myStatus === 'finished'
          ? ch.myQuizId && <Link className="m-btn ghost" to={`/quiz/${ch.myQuizId}`}>Review your answers</Link>
          : <button className="m-btn" onClick={() => play(ch)}>{ch.myStatus === 'playing' ? 'Resume' : `Start · ${ch.total} questions`}</button>}
      </section>
      <ol className="m-panel fr-board">
        {players.map((p) => <PlayerRow key={p.user.id} p={p} total={ch.total} />)}
      </ol>
      {hiddenOnes && <p className="muted fr-note">Scores are hidden until you finish yours, so nobody can peek.</p>}
      {ch.revealed && <p className="muted fr-note">Ranked by marks, then by time taken.</p>}
    </div>
  );
}
