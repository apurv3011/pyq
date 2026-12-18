import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { parseIdentifier } from '../../lib/identifier';
import { Alert, AuthLayout, Field, GoogleButton, IdentifierField, PasswordField } from './parts';

export default function Signup() {
  const nav = useNavigate();
  const { setUser } = useAuth();
  const cfg = useAsync(() => api.authConfig(), []);
  const [name, setName] = useState('');
  const [who, setWho] = useState('');
  const [pw, setPw] = useState('');
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [fe, setFe] = useState<Record<string, string>>({});

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const f: Record<string, string> = {};
    if (!name.trim()) f.name = 'Enter your name.';
    const id = parseIdentifier(who);
    if (!id) f.who = 'Enter a valid email or 10-digit mobile number.';
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) f.pw = 'Use at least 8 characters with a letter and a number.';
    if (!terms) f.terms = 'Accept the Terms and Privacy Policy to continue.';
    setFe(f); setErr('');
    if (Object.keys(f).length) return;
    setBusy(true);
    try {
      const r = await api.signup({ name, identifier: who, password: pw, acceptTerms: true });
      setUser(r.user);
      if (r.verify.sent) nav('/verify', { replace: true, state: { devCode: r.verify.devCode, to: r.user.email } });
      else nav('/welcome', { replace: true });
    } catch (x) {
      const m = x instanceof ApiError ? x.friendly : 'Could not create the account. Try again.';
      if (x instanceof ApiError && x.data.error === 'weak_password') setFe({ pw: m }); else setErr(m);
    } finally { setBusy(false); }
  };
  const google = async (credential: string) => {
    setErr('');
    try { const r = await api.google(credential); setUser(r.user); nav(r.isNew ? '/welcome' : '/', { replace: true }); }
    catch (x) { setErr(x instanceof ApiError ? x.friendly : 'Google sign-in failed.'); }
  };
  const mobile = parseIdentifier(who)?.type === 'mobile';

  return (
    <AuthLayout>
      <h1>Create your account</h1>
      <p className="asub">Save your progress and practise on any device.</p>
      <form onSubmit={submit} noValidate>
        {err && <Alert>{err}{err.includes('Log in instead') && <> <Link to="/login">Log in</Link></>}</Alert>}
        <Field id="nm" label="Full name" error={fe.name}>
          <input id="nm" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!fe.name} />
        </Field>
        <IdentifierField value={who} onChange={setWho} error={fe.who}
          help={mobile ? 'Mobile sign-up works now. Codes by SMS are not available yet, so verification applies to email only.' : who.includes('@') ? 'We will send a 6-digit code to verify this address.' : undefined} />
        <PasswordField value={pw} onChange={setPw} autoComplete="new-password" meter error={fe.pw} />
        <div className="arow">
          <label className="achk"><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} /> I agree to the <Link to="/terms" target="_blank">Terms</Link> and <Link to="/privacy" target="_blank">Privacy Policy</Link></label>
        </div>
        {fe.terms && <p className="ahelp bad" role="alert">{fe.terms}</p>}
        <button className="abtn" type="submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
      <div className="aor">or</div>
      <GoogleButton clientId={cfg.data?.googleClientId ?? null} text="signup_with" onCredential={google} onError={setErr} />
      <p className="aalt">Already have an account? <Link to="/login">Log in</Link></p>
    </AuthLayout>
  );
}
