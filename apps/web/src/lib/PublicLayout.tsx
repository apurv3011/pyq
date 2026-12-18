import { Link } from 'react-router-dom';
import { Brand } from './Brand';
import { Icon } from './Icons';
import { useTheme } from './theme';
import { useAuth } from './auth';
import '../landing.css';

function ThemeToggle() {
  const [t, set] = useTheme();
  return (
    <button className="theme-btn icon" onClick={() => set(t === 'dark' ? 'light' : 'dark')} aria-label={t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
      <Icon name={t === 'dark' ? 'sun' : 'moon'} size={18} />
    </button>
  );
}

/** header and footer for the pages logged-out visitors can open: landing, question and browse pages */
export function PublicLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  return (
    <div className="ld">
      <header className="ld-nav">
        <Brand />
        <nav>
          <Link className="ld-navlink" to="/pyq">Browse PYQs</Link>
          <ThemeToggle />
          {user ? <Link className="m-btn" to="/">Open app</Link> : <>
            <Link className="m-btn ghost" to="/login">Log in</Link>
            <Link className="m-btn" to="/signup">Sign up free</Link>
          </>}
        </nav>
      </header>
      {children}
      <footer className="ld-foot">
        <Brand />
        <span className="muted">Previous-year questions for UPPCS, BPSC and other State PCS exams.</span>
        <nav><Link to="/pyq">Browse PYQs</Link><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link>{user ? <Link to="/">Open app</Link> : <><Link to="/login">Log in</Link><Link to="/signup">Sign up</Link></>}</nav>
      </footer>
    </div>
  );
}
