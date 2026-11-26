import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { parseIdentifier } from '../../lib/identifier';
import { Alert, AuthLayout, GoogleButton, IdentifierField, PasswordField } from './parts';

export default function Login() {
  const nav = useNavigate();
  const next = (useLocation().state as { next?: string } | null)?.next ?? '/';
  const { setUser } = useAuth();
  const cfg = useAsync(() => api.authConfig(), []);
  const [who, setWho] = useState('');
  const [pw, setPw] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [whoErr, setWhoErr] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(''); setWhoErr('');
    if (!parseIdentifier(who)) { setWhoErr('Enter a valid email'); return; }
    if (!pw) { setErr('Enter your password.'); return; }
    setBusy(true);
    try { const r = await api.login({ identifier: who, password: pw, remember }); setUser(r.user); nav(next, { replace: true }); }
    catch (x) { setErr(x instanceof ApiError ? x.friendly : 'Could not log in. Check your connection and try again.'); }
    finally { setBusy(false); }
  };
  const google = async (credential: string) => {
    setErr('');
    try { const r = await api.google(credential); setUser(r.user); nav(r.isNew ? '/welcome' : next, { replace: true }); }
    catch (x) { setErr(x instanceof ApiError ? x.friendly : 'Google sign-in failed.'); }
  };

  return (
    <AuthLayout>
      <h1>Welcome back</h1>
      <p className="asub">Log in to continue your practice.</p>
      <form onSubmit={submit} noValidate>
        {err && <Alert>{err}</Alert>}
        <IdentifierField value={who} onChange={setWho} error={whoErr} />
        <PasswordField value={pw} onChange={setPw} autoComplete="current-password" />
        <div className="arow">
          <label className="achk"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Keep me signed in for 30 days</label>
          <Link to="/forgot">Forgot password?</Link>
        </div>
        <button className="abtn" type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
      <div className="aor">or</div>
      <GoogleButton clientId={cfg.data?.googleClientId ?? null} text="continue_with" onCredential={google} onError={setErr} />
      <p className="aalt">New to QuestionHour? <Link to="/signup">Create an account</Link></p>
    </AuthLayout>
  );
}
