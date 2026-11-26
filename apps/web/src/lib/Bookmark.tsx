import { useEffect, useState } from 'react';
import { api } from '../api';
import type { Question } from '../types';

/** bookmark toggle for any question; remembers the state in the notebook, profile and Bookmarks list */
export function BookmarkButton({ q }: { q: Pick<Question, 'id' | 'bookmarked'> }) {
  const [on, setOn] = useState(!!q.bookmarked);
  useEffect(() => setOn(!!q.bookmarked), [q.id, q.bookmarked]);
  const toggle = () => {
    const next = !on;
    setOn(next);
    api.bookmark(q.id, next).catch(() => setOn(!next));
  };
  return (
    <button type="button" className={'btn small bm' + (on ? ' on' : '')} onClick={toggle} aria-pressed={on} title={on ? 'Remove bookmark' : 'Bookmark this question'}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M7 4h10v16l-5-4-5 4z" /></svg>
      {on ? 'Bookmarked' : 'Bookmark'}
    </button>
  );
}
