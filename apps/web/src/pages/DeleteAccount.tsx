import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useAuth } from '../lib/auth';
import { PublicLayout } from '../lib/PublicLayout';

/**
 * Delete your account. Works signed in (the form) or signed out (how to do it), so the Play Store
 * listing can link here.
 */
export default function DeleteAccount() {
  const { user, setUser } = useAuth();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [typed, setTyped] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => { document.title = 'Delete your account – QuestionHour'; }, []);

  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      await api.deleteAccount({ password: user?.hasPassword ? pw : undefined, confirm: typed.trim() });
      setDone(true); setUser(null);
    } catch (x) { setErr(x instanceof ApiError ? x.friendly : 'Could not delete the account. Try again.'); }
    finally { setBusy(false); }
  };

  return (
    <PublicLayout>
      <main className="pq legal">
        <h1>Delete your account</h1>
        {done ? (
          <>
            <p className="del-done" role="status">Your account and all its data have been deleted. Thank you for practising with QuestionHour, and all the best for your exam.</p>
            <button className="m-btn" onClick={() => nav('/', { replace: true })}>Go to the home page</button>
          </>
        ) : (
          <>
            <p>Deleting your QuestionHour account removes, straight away and for good:</p>
            <ul>
              <li>your account: name, username, email or mobile number, password and Google sign-in link;</li>
              <li>your profile and avatar;</li>
              <li>all your answers, quiz and exam results, stats, streaks and badges;</li>
              <li>your notes, bookmarks and Notebook;</li>
              <li>your forum threads, posts, comments, votes and reactions, your follows and your challenges.</li>
            </ul>
            <p>This cannot be undone. Copies in our providers' backups expire on their normal schedule. See the <Link to="/privacy">Privacy Policy</Link>.</p>

            {user ? (
              <form className="del-form" onSubmit={go}>
                <p>Signed in as <b>{user.name}</b>{user.email ? <> ({user.email})</> : user.mobile ? <> ({user.mobile})</> : null}.</p>
                {user.hasPassword && (
                  <label><span>Your password</span>
                    <input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
                  </label>
                )}
                <label><span>Type <b>DELETE</b> to confirm</span>
                  <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} required />
                </label>
                {err && <p className="bad" role="alert">{err}</p>}
                <div className="del-acts">
                  <button className="m-btn danger" disabled={busy || typed.trim() !== 'DELETE' || (user.hasPassword && !pw)}>{busy ? 'Deleting…' : 'Delete my account'}</button>
                  <Link className="m-btn ghost" to="/profile">Cancel</Link>
                </div>
              </form>
            ) : (
              <>
                <h2>How to delete it</h2>
                <ol>
                  <li><Link to="/login" state={{ next: '/delete-account' }}>Log in</Link> on this website or in the app.</li>
                  <li>Go to <b>Profile → Delete account</b> (or come back to this page).</li>
                  <li>Confirm with your password, or by typing DELETE if you use Google sign-in.</li>
                </ol>
                <Link className="m-btn danger" to="/login" state={{ next: '/delete-account' }}>Log in to delete your account</Link>
              </>
            )}
          </>
        )}
      </main>
    </PublicLayout>
  );
}
