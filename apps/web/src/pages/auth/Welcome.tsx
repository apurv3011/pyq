import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api';
import { useAuth } from '../../lib/auth';
import { AuthLayout, Field } from './parts';

export default function Welcome() {
  const nav = useNavigate();
  const { user } = useAuth();
  const [exam, setExam] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      const p = await api.profile();
      const { memberSince, ...rest } = p; void memberSince;
      await api.saveProfile({ ...rest, targetExam: exam.trim(), targetDate: date });
    } finally { setBusy(false); nav('/', { replace: true }); }
  };
  return (
    <AuthLayout>
      <h1>Welcome, {user?.name.split(' ')[0]}</h1>
      <p className="asub">Two quick things so the dashboard can count down to your exam. You can change them later in Profile.</p>
      <form onSubmit={save}>
        <Field id="exam" label="Which exam are you preparing for?"><input id="exam" value={exam} onChange={(e) => setExam(e.target.value)} placeholder="e.g. UPSC CSE Prelims 2027" maxLength={60} /></Field>
        <Field id="date" label="Exam date (optional)"><input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <button className="abtn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Continue'}</button>
      </form>
      <p className="aalt"><button className="linkbtn" onClick={() => nav('/', { replace: true })}>Skip for now</button></p>
    </AuthLayout>
  );
}
