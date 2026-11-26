import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { useAuth } from '../../lib/auth';
import { Alert, AuthLayout, Field } from './parts';

export default function Verify() {
  const nav = useNavigate();
  const st = (useLocation().state ?? {}) as { devCode?: string; to?: string };
  const { user, refresh } = useAuth();
  const [code, setCode] = useState('');
  const [dev, setDev] = useState(st.devCode ?? '');
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api.verifyEmail(code); await refresh(); nav('/welcome', { replace: true }); }
    catch (x) { setErr(x instanceof ApiError ? x.friendly : 'Could not verify. Try again.'); }
    finally { setBusy(false); }
  };
  const resend = async () => {
    setErr(''); setNote('');
    try { const r = await api.resendCode(); setDev(r.devCode ?? ''); setNote('A new code is on its way.'); }
    catch (x) { setErr(x instanceof ApiError ? x.friendly : 'Could not send a code.'); }
  };
  return (
    <AuthLayout>
      <h1>Verify your email</h1>
      <p className="asub">We sent a 6-digit code to <b>{st.to ?? user?.email ?? 'your email'}</b>. It works for 15 minutes.</p>
      {err && <Alert>{err}</Alert>}
      {note && <p className="ahelp" role="status">{note}</p>}
      {dev && <p className="devhint">Development mode: your code is <b>{dev}</b>. It is shown here only because no email service is configured.</p>}
      <form onSubmit={submit} noValidate>
        <Field id="code" label="Verification code">
          <input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} autoFocus />
        </Field>
        <button className="abtn" type="submit" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Verify'}</button>
      </form>
      <p className="aalt"><button className="linkbtn" onClick={resend}>Send a new code</button> · <Link to="/welcome">Skip for now</Link></p>
    </AuthLayout>
  );
}
