import { useEffect, useId, useRef, useState } from 'react';
import { Brand } from '../../lib/Brand';
import { useTheme } from '../../lib/theme';
import { looksLikeNumber, passwordRules } from '../../lib/identifier';

const Svg = ({ d, size = 20 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

const FEATURES: [string, string][] = [
  ['M12 3.5 20.5 12 12 20.5 3.5 12z', 'Practice and timed Exam modes'],
  ['M6 3h11l3 3v15H6zM9 11h7M9 15h5', 'Mistakes Notebook and Smart Quiz'],
  ['M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', 'Memory Heatmap shows what is fading'],
  ['M4 12a8 8 0 1 0 3-6.2M4 4v4h4', 'Progress syncs across phone and laptop'],
];
const TILES = ['strong', 'strong', 'average', 'weak', 'strong', 'learning', 'average', 'strong', 'weak', 'average', 'strong', 'learning', 'strong', 'strong', 'weak', 'average'];

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-l"><Brand /><div className="auth-form">{children}</div></div>
      <aside className="auth-promo">
        <h2>Every wrong answer is a point you can win back.</h2>
        <p>Practise 22,709 previous-year questions, sit timed exams, and let the Notebook and Smart Quiz bring your mistakes back until you have fixed them.</p>
        {FEATURES.map(([d, t]) => <div className="feat" key={t}><span><Svg d={d} /></span>{t}</div>)}
        <div className="tiles" aria-hidden="true">{TILES.map((c, i) => <i key={i} className={'hc ' + c} />)}</div>
      </aside>
    </div>
  );
}

export function Field({ id, label, help, error, prefix, children }: { id: string; label: string; help?: string; error?: string; prefix?: string; children: React.ReactNode }) {
  return (
    <div className="af">
      <label htmlFor={id}>{label}</label>
      <div className={'ain' + (error ? ' err' : '')}>{prefix && <span className="apre">{prefix}</span>}{children}</div>
      {error ? <p className="ahelp bad" id={id + '-d'} role="alert">{error}</p> : help ? <p className="ahelp" id={id + '-d'}>{help}</p> : null}
    </div>
  );
}

export function IdentifierField({ value, onChange, error, help }: { value: string; onChange: (v: string) => void; error?: string; help?: string }) {
  const num = looksLikeNumber(value) && !value.includes('@');
  return (
    <Field id="who" label="Email or mobile number" error={error} help={help ?? (num ? undefined : 'Mobile numbers: 10 digits, +91 assumed.')} prefix={num && !value.trim().startsWith('+') ? '+91' : undefined}>
      <input id="who" name="username" autoComplete="username" inputMode={num ? 'tel' : 'email'} value={value} onChange={(e) => onChange(e.target.value)}
        aria-describedby="who-d" aria-invalid={!!error} placeholder="you@example.com or 98765 43210" />
    </Field>
  );
}

export function PasswordField({ id = 'pw', label = 'Password', value, onChange, error, autoComplete, meter = false }: {
  id?: string; label?: string; value: string; onChange: (v: string) => void; error?: string; autoComplete: string; meter?: boolean;
}) {
  const [show, setShow] = useState(false);
  const rules = passwordRules(value);
  const score = value ? rules.filter((r) => r.ok).length + (value.length >= 8 ? 1 : 0) : 0;
  return (
    <div className="af">
      <label htmlFor={id}>{label}</label>
      <div className={'ain' + (error ? ' err' : '')}>
        <input id={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} />
        <button type="button" className="eye" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>
          <Svg d={show ? 'M3 3l18 18M10.6 6.2A9.8 9.8 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.2 3.8M6.2 7.6A17 17 0 0 0 2 12s3.600 6 10 6c1.500 0 2.800-.3 4-.8' : 'M2 12s3.600-7 10-7 10 7 10 7-3.600 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'} />
        </button>
      </div>
      {meter && (
        <>
          <div className="meter" aria-hidden="true">{[1, 2, 3, 4].map((n) => <i key={n} className={n <= score ? 'on' : ''} />)}</div>
          <ul className="rules">{rules.map((r) => <li key={r.label} className={r.ok ? 'ok' : ''}><Svg size={14} d={r.ok ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14z'} />{r.label}</li>)}</ul>
        </>
      )}
      {error && <p className="ahelp bad" role="alert">{error}</p>}
    </div>
  );
}

export function Alert({ children }: { children: React.ReactNode }) {
  return <div className="aalert" role="alert"><Svg size={18} d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5v5.500M12 16.500v.500" /><span>{children}</span></div>;
}

declare global { interface Window { google?: { accounts: { id: { initialize: (o: unknown) => void; renderButton: (el: HTMLElement, o: unknown) => void } } } } }
let gsi: Promise<void> | null = null;
const loadGsi = () => (gsi ??= new Promise<void>((ok, fail) => {
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = () => ok(); s.onerror = () => { gsi = null; fail(new Error('Could not load Google sign-in')); };
  document.head.appendChild(s);
}));

/** Google's own button (required for ID-token sign-in); a disabled look-alike when the server has no client ID */
export function GoogleButton({ clientId, text, onCredential, onError }: {
  clientId: string | null; text: 'signin_with' | 'signup_with' | 'continue_with'; onCredential: (c: string) => void; onError: (m: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [theme] = useTheme();
  const cb = useRef(onCredential); cb.current = onCredential;
  const err = useRef(onError); err.current = onError;
  const id = useId();
  useEffect(() => {
    if (!clientId || !box.current) return;
    let live = true;
    loadGsi().then(() => {
      if (!live || !box.current || !window.google) return;
      window.google.accounts.id.initialize({ client_id: clientId, callback: (r: { credential: string }) => cb.current(r.credential) });
      box.current.innerHTML = '';
      window.google.accounts.id.renderButton(box.current, { type: 'standard', theme: theme === 'dark' ? 'filled_black' : 'outline', size: 'large', text, shape: 'rectangular', logo_alignment: 'left', width: Math.min(400, box.current.clientWidth || 400) });
    }).catch((e) => err.current(e.message));
    return () => { live = false; };
  }, [clientId, text, theme]);
  if (!clientId) {
    return (
      <button type="button" className="gbtn off" disabled aria-describedby={id} title="Google sign-in is not set up on this server yet">
        <GLogo />{text === 'signup_with' ? 'Sign up with Google' : 'Continue with Google'}
        <span id={id} className="sr">Not available: the server has no Google client ID configured.</span>
      </button>
    );
  }
  return <div ref={box} className="gbox" />;
}
export const GLogo = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>
);
