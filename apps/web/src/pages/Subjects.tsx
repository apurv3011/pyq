import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';

export default function Subjects() {
  const subjects = useAsync(() => api.subjects(), []);
  const stats = useAsync(() => api.stats(), []);
  if (subjects.error) return <p className="err">Could not load subjects: {subjects.error}</p>;
  const total = subjects.data?.reduce((a, s) => a + s.count, 0) ?? 0;
  const st = stats.data;
  return (
    <>
      <p className="muted">
        {total.toLocaleString()} previous-year questions (UPPCS, BPSC and other State PCS papers).
        {st && st.attempted > 0 && <> You have attempted {st.attempted.toLocaleString()} — {Math.round((100 * st.correct) / st.attempted)}% correct.</>}
      </p>
      <div className="grid">
        {subjects.data?.filter((s) => s.count > 0).map((s) => (
          <Link key={s.slug} to={`/s/${s.slug}`} className="card">
            <span className="card-title">{s.name}</span>
            <span className="card-sub">{s.count.toLocaleString()} questions</span>
          </Link>
        ))}
      </div>
    </>
  );
}
