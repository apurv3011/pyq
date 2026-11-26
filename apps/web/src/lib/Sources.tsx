import { useState } from 'react';
import type { Source } from '../types';

const label = (s: Source) => s.label?.trim() || [s.board, s.stage, s.year].filter(Boolean).join(' ');

/** every paper this question has appeared in */
export function Sources({ sources, limit = 6 }: { sources: Source[]; limit?: number }) {
  const [all, setAll] = useState(false);
  const names = [...new Set(sources.map(label).filter(Boolean))];
  if (!names.length) return <div className="src-row muted">Exam not recorded for this question.</div>;
  const shown = all ? names : names.slice(0, limit);
  return (
    <div className="src-row">
      <span className="muted">Appeared in</span>
      {shown.map((n) => <span className="src" key={n}>{n}</span>)}
      {names.length > limit && <button type="button" className="linkbtn" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `+${names.length - limit} more`}</button>}
    </div>
  );
}
