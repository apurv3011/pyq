import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAsync } from '../lib/useAsync';
import { ExamPicker, putExam, type ExamChoice } from '../lib/ExamPicker';

const KIND_LABEL: Record<string, string> = {
  plain: 'Direct', match: 'Match the following', statements: 'Statements', order: 'Arrange / chronology',
  pairs: 'Pairs', pairopts: 'Matched options', pairopts_raw: 'Matched options', assertion: 'Assertion–Reason',
};

export default function SubjectPage() {
  const { slug = '' } = useParams();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const d = useAsync(() => api.subject(slug), [slug]);
  const exams = useAsync(() => api.exams(slug), [slug]);
  const [exam, setExam] = useState<ExamChoice>({ exam: sp.get('exam') ?? '', stage: (sp.get('stage') as ExamChoice['stage']) ?? '' });
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [year, setYear] = useState('');
  const [shuffle, setShuffle] = useState(true);

  if (d.error) return <p className="err">{d.error}</p>;
  if (!d.data) return <p className="muted">Loading…</p>;

  const go = (topic?: number) => {
    const p = new URLSearchParams({ subject: slug });
    if (topic) p.set('topic', String(topic));
    if (kind) p.set('kind', kind);
    if (status) p.set('status', status);
    if (year) p.set('year', year);
    putExam(p, exam);
    if (shuffle) p.set('seed', String(Date.now() % 100000));
    nav('/practice?' + p);
  };

  const groups = new Map<string, typeof d.data.topics>();
  for (const t of d.data.topics) groups.set(t.group, [...(groups.get(t.group) ?? []), t]);
  const kinds = d.data.kinds.filter((k) => k.kind !== 'pairopts_raw');

  return (
    <>
      <p><Link to="/subjects" className="back">← All subjects</Link></p>
      <h2 className="h2">{d.data.subject.name}</h2>
      <div className="filters">
        <label>Type
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All types</option>
            {kinds.map((k) => <option key={k.kind} value={k.kind}>{KIND_LABEL[k.kind] ?? k.kind} ({k.count})</option>)}
          </select>
        </label>
        <label>Show
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Everything</option>
            <option value="unattempted">Not attempted</option>
            <option value="wrong">Last answer wrong</option>
            <option value="bookmarked">Bookmarked</option>
          </select>
        </label>
        <ExamPicker exams={exams.data} value={exam} onChange={setExam} />
        <label>Year
          <input value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder={`${d.data.years.min ?? ''}–${d.data.years.max ?? ''}`} />
        </label>
        <label className="check"><input type="checkbox" checked={shuffle} onChange={(e) => setShuffle(e.target.checked)} /> Shuffle</label>
        <button className="btn primary" onClick={() => go()}>Practice all</button>
      </div>
      {[...groups.entries()].map(([g, ts]) => (
        <section key={g}>
          {g && <h3 className="h3">{g}</h3>}
          <div className="topics">
            {ts.map((t) => (
              <button key={t.id} className="topic" onClick={() => go(t.id)}>
                <span>{t.name}</span><span className="count">{t.count}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
