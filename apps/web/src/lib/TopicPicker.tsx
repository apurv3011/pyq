import { api } from '../api';
import { useAsync } from './useAsync';
import { Loading } from './Shimmer';

/** one subject's topics as a collapsible checklist; nothing ticked means "all topics of this subject" */
export function TopicPicker({ slug, selected, onToggle, onClear, open }: {
  slug: string; selected: number[]; onToggle: (id: number) => void; onClear: () => void; open: boolean;
}) {
  const d = useAsync(() => api.subject(slug), [slug]);
  if (d.error) return <p className="err">{d.error}</p>;
  if (!d.data) return <Loading text="Loading topics…" />;
  const { subject, topics } = d.data;
  return (
    <details className="paper-topics" open={open}>
      <summary>
        <b>{subject.name}</b>
        <small className="muted"> · {selected.length ? `${selected.length} of ${topics.length} topics` : `all ${topics.length} topics`}</small>
      </summary>
      {selected.length > 0 && <button type="button" className="btn small" onClick={onClear}>Clear selection</button>}
      <div className="topic-pick">
        {topics.map((t) => (
          <label key={t.id} className={selected.includes(t.id) ? 'on' : ''}>
            <input type="checkbox" checked={selected.includes(t.id)} onChange={() => onToggle(t.id)} />
            <span>{t.name}</span><small>{t.count}</small>
          </label>
        ))}
      </div>
    </details>
  );
}
