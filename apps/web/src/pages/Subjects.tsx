import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { ExamPicker, putExam, NO_EXAM } from '../lib/ExamPicker';

export default function Subjects() {
  const subjects = useAsync(() => api.subjects(), []);
  const stats = useAsync(() => api.stats(), []);
  const exams = useAsync(() => api.exams(), []);
  const nav = useNavigate();
  const [exam, setExam] = useState(NO_EXAM);
  const [shuffle, setShuffle] = useState(true);
  const examQs = (extra: Record<string, string> = {}) => putExam(new URLSearchParams(extra), exam).toString();
  const practise = () => nav('/practice?' + examQs(shuffle ? { seed: String(Date.now() % 100000) } : {}));
  if (subjects.error) return <p className="err">Could not load subjects: {subjects.error}</p>;
  const total = subjects.data?.reduce((a, s) => a + s.count, 0) ?? 0;
  const st = stats.data;
  return (
    <>
      <p className="muted">
        {total.toLocaleString()} previous-year questions (UPPCS, BPSC and other State PCS papers).
        {st && st.attempted > 0 && <> You have attempted {st.attempted.toLocaleString()} — {Math.round((100 * st.correct) / st.attempted)}% correct.</>}
      </p>
      <h3 className="h3">Practise by exam</h3>
      <div className="filters">
        <ExamPicker exams={exams.data} value={exam} onChange={setExam} />
        <label className="check"><input type="checkbox" checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} /> Shuffle</label>
        <button className="btn primary" disabled={!exam.exam} onClick={practise}>Practise</button>
        <Link className="btn" to={'/quiz/new?' + examQs()}>Take a quiz</Link>
      </div>
      {exam.exam && <p className="muted">Pick a subject below to practise only its {exams.data?.find((x) => x.slug === exam.exam)?.name} questions.</p>}
      <div className="grid">
        {subjects.data?.filter((s) => s.count > 0).map((s) => (
          <Link key={s.slug} to={`/s/${s.slug}` + (exam.exam ? '?' + examQs() : '')} className="card">
            <span className="card-title">{s.name}</span>
            <span className="card-sub">{s.count.toLocaleString()} questions</span>
          </Link>
        ))}
      </div>
    </>
  );
}
