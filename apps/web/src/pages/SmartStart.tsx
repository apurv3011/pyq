import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { withReplace } from '../lib/startQuiz';

/** /quiz/smart: build a Smart Quiz from the notebook and jump straight into it */
export default function SmartStart() {
  const nav = useNavigate();
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    withReplace((replace) => api.smartQuiz(replace))
      .then((r) => { if (live) nav(r ? `/quiz/${r.id}` : '/', { replace: true }); })
      .catch((e) => live && setErr(String(e.message).replace(/^\d+\s*/, '')));
    return () => { live = false; };
  }, [nav]);
  if (err) return (
    <div className="empty">
      <p>{err}.</p>
      <p><Link to="/" className="btn light">Back to Overview</Link></p>
    </div>
  );
  return <p className="muted">Building your Smart Quiz…</p>;
}
