import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../../api';
import { parseIdentifier } from '../../lib/identifier';
import { Alert, AuthLayout, IdentifierField, PasswordField, Field } from './parts';

export default function Forgot() {
  const [who, setWho] = useState('');
  const [stage, setStage] = useState<'ask' | 'code' | 'done'>('ask');
  const [info, setInfo] = useState('');
  const [dev, setDev] = useState('');
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (!parseIdentifier(who)) { setErr('Enter a valid email or 10-digit mobile number.'); return; }
    setBusy(true);
    try {
      const r = await api.forgot(who);
      setInfo(r.message); setDev(r.devCode ?? '');
      setStage(r.channel === 'email' ? 'code' : 'ask');
    } catch (x) { setErr(x instanceof ApiError ? x.friendly : 'Something went wrong.'); }
    finally { setBusy(false); }
  };
  const reset = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api.reset({ identifier: who, code, password: pw }); setStage('done'); }
    catch (x) { setErr(x instanceof ApiError ? x.friendly : 'Could not reset the password.'); }
    finally { setBusy(false); }
  };

  return (
    <AuthLayout>
      {stage === 'done' ? (
        <>
          <h1>Password changed</h1>
          <p className="asub">You have been signed out everywhere. Log in with your new password.</p>
          <Link className="abtn" to="/login">Go to log in</Link>
        </>
      ) : (
        <>
          <h1>Reset your password</h1>
          <p className="asub">{stage === 'ask' ? 'Enter your email and we will send you a code.' : info}</p>
          {err && <Alert>{err}</Alert>}
          {stage === 'ask' ? (
            <form onSubmit={ask} noValidate>
              <IdentifierField value={who} onChange={setWho} help="Reset by mobile is not available yet. Use your email, or sign in with Google." />
              {info && <p className="ahelp">{info}</p>}
              <button className="abtn" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send code'}</button>
            </form>
          ) : (
            <form onSubmit={reset} noValidate>
              {dev && <p className="devhint">Development mode: your code is <b>{dev}</b>. It is shown here only because no email service is configured.</p>}
              <Field id="code" label="6-digit code"><input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
              <PasswordField id="npw" label="New password" value={pw} onChange={setPw} autoComplete="new-password" meter />
              <button className="abtn" type="submit" disabled={busy || code.length !== 6}>{busy ? 'Saving…' : 'Change password'}</button>
            </form>
          )}
          <p className="aalt"><Link to="/login">Back to log in</Link></p>
        </>
      )}
    </AuthLayout>
  );
}
