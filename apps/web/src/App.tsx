import { Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { lazy, Suspense, useState } from 'react';
import Home from './pages/Home';
const Subjects = lazy(() => import('./pages/Subjects'));
const SubjectPage = lazy(() => import('./pages/Subject'));
const Practice = lazy(() => import('./pages/Practice'));
const StatsPage = lazy(() => import('./pages/Stats'));
const ProfilePage = lazy(() => import('./pages/Profile'));
const QuizSetup = lazy(() => import('./pages/QuizSetup'));
const PaperPage = lazy(() => import('./pages/Paper'));
const QuizPage = lazy(() => import('./pages/Quiz'));
const Notebook = lazy(() => import('./pages/Notebook'));
const Heatmap = lazy(() => import('./pages/Heatmap'));
const Forum = lazy(() => import('./pages/Forum'));
const ForumThread = lazy(() => import('./pages/ForumThread'));
const ForumMod = lazy(() => import('./pages/ForumMod'));
const Person = lazy(() => import('./pages/Person'));
const Friends = lazy(() => import('./pages/Friends'));
const ChallengePage = lazy(() => import('./pages/Challenge'));
const Resources = lazy(() => import('./pages/Resources'));
const Constitution = lazy(() => import('./pages/Constitution'));
import Login from './pages/auth/Login';
const Signup = lazy(() => import('./pages/auth/Signup'));
const Landing = lazy(() => import('./pages/Landing'));
const Privacy = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Privacy })));
const Terms = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Terms })));
const DeleteAccount = lazy(() => import('./pages/DeleteAccount'));
const PublicQuestion = lazy(() => import('./pages/PublicQuestion'));
const PublicBrowse = lazy(() => import('./pages/PublicBrowse'));
const Forgot = lazy(() => import('./pages/auth/Forgot'));
const Verify = lazy(() => import('./pages/auth/Verify'));
const Welcome = lazy(() => import('./pages/auth/Welcome'));
import { AuthProvider, useAuth } from './lib/auth';
import { Brand } from './lib/Brand';
import { api } from './api';
import { useAsync } from './lib/useAsync';
import { ChromeProvider, useChrome } from './lib/chrome';
import { Icon } from './lib/Icons';
import { daysUntil } from './lib/time';
import { useTheme } from './lib/theme';
import { Loading } from './lib/Shimmer';

const SIDE: [string, string, string][] = [
  ['/', 'Overview', 'overview'], ['/practice', 'Practice', 'practice'], ['/quiz/new', 'Take Quiz', 'quiz'], ['/paper', 'Question Paper', 'paper'], ['/notebook', 'Notebook', 'notebook'],
  ['/heatmap', 'Memory Heatmap', 'heatmap'], ['/forum', 'Forum', 'forum'], ['/friends', 'Friends', 'friends'], ['/subjects', 'Subjects', 'subjects'], ['/resources', 'Resources', 'resources'], ['/practice?status=bookmarked', 'Bookmarks', 'bookmarks'], ['/profile', 'Profile', 'profile'],
];
const TABS: [string, string, string][] = [
  ['/', 'Home', 'overview'], ['/practice', 'Practice', 'practice'], ['/quiz/new', 'Quiz', 'quiz'], ['/notebook', 'Notebook', 'notebook'], ['/forum', 'Forum', 'forum'], ['/friends', 'Friends', 'friends'], ['/profile', 'Profile', 'profile'],
];

function ThemeButton({ compact = false }: { compact?: boolean }) {
  const [t, set] = useTheme();
  return (
    <button className={'theme-btn' + (compact ? ' icon' : '')} onClick={() => set(t === 'dark' ? 'light' : 'dark')}
      aria-label={t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} title={t === 'dark' ? 'Light theme' : 'Dark theme'}>
      <Icon name={t === 'dark' ? 'sun' : 'moon'} size={18} />{!compact && (t === 'dark' ? 'Light theme' : 'Dark theme')}
    </button>
  );
}
const useActive = (to: string) => {
  const loc = useLocation();
  const [path, query] = to.split('?');
  if (query) return loc.pathname === path && loc.search.includes(query.split('=')[1]);
  if (path === '/') return loc.pathname === '/';
  if (path === '/quiz/new') return loc.pathname === '/quiz/new';
  if (path === '/quiz/smart') return loc.pathname === '/quiz/smart';
  if (path === '/practice') return loc.pathname === '/practice' && !loc.search.includes('bookmarked');
  return loc.pathname.startsWith(path);
};
function SideItem({ to, label, icon, tab = false }: { to: string; label: string; icon: string; tab?: boolean }) {
  const on = useActive(to);
  return <Link to={to} className={(tab ? '' : 'nav-item ') + (on ? 'active' : '')}><Icon name={icon} size={tab ? 22 : 20} />{label}</Link>;
}

function Sidebar() {
  const me = useAsync(() => api.profile(), []);
  const { user, logout } = useAuth();
  const left = me.data?.targetDate ? daysUntil(me.data.targetDate) : null;
  return (
    <aside className="side">
      <div className="side-top"><Brand /></div>
      {SIDE.map(([to, label, icon]) => <SideItem key={to} to={to} label={label} icon={icon} />)}
      {/* <div className="side-foot">
        <div className="countdown">
          {left != null && left >= 0
            ? <><b>{me.data?.targetExam || 'Exam'}</b><p><span className="cd-n">{left}</span> day{left === 1 ? '' : 's'} to go</p></>
            : <><b>{me.data?.targetExam || 'Your exam'}</b><p>Set your exam date to see a countdown.</p><Link to="/profile">Set date</Link></>}
        </div>
        <ThemeButton />
        <div className="userchip">
          <span className="uavatar" aria-hidden="true">{user?.name?.[0]?.toUpperCase()}</span>
          <span className="uwho"><b>{user?.name}</b><small>{user?.email ?? (user?.mobile ? `+91 ${user.mobile}` : '')}</small></span>
          <button className="usignout" onClick={logout} title="Sign out" aria-label="Sign out"><Icon name="signout" size={18} /></button>
        </div>
      </div> */}
    </aside>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const { hidden } = useChrome();
  const { user } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const loc = useLocation();
  const narrow = ['/practice', '/quiz', '/s/'].some((p) => loc.pathname.startsWith(p));
  // the page keeps the same position in the tree whether or not the chrome is shown, so it is never remounted
  return (
    <div className={hidden ? 'fullscreen' : 'shell'}>
      {!hidden && <Sidebar />}
      <div className={hidden ? 'fs-body' : 'content'}>
        {!hidden && <div className="mbar"><Brand /><ThemeButton compact /></div>}
        {!hidden && <div className="tbar"><ThemeButton compact /></div>}
        {!hidden && user?.email && !user.emailVerified && !dismissed && (
          <div className="vbanner" role="status">
            <span>Verify your email to protect your account.</span>
            <Link to="/verify">Verify now</Link>
            <button onClick={() => setDismissed(true)} aria-label="Dismiss">Later</button>
          </div>
        )}
        <div className={'page' + (narrow ? ' narrow' : '') + (hidden ? ' bare' : '')}>{children}</div>
      </div>
      {!hidden && <nav className="tabbar" aria-label="Main">{TABS.map(([to, label, icon]) => <SideItem key={to} to={to} label={label} icon={icon} tab />)}</nav>}
    </div>
  );
}

const AUTH_PATHS = ['/login', '/signup', '/forgot'];
/** question and browse pages anyone can open (also served pre-filled to search engines) */
const isPublic = (p: string) => /^\/(q\/\d|pyq(\/|$))/.test(p);

/** a signed-in user opening a public page goes to the same place inside the app */
function PublicToApp() {
  const { id, subject, topic } = useParams();
  const qid = parseInt(id ?? '');
  if (Number.isInteger(qid)) return <Navigate to={`/practice?id=${qid}`} replace />;
  const tid = parseInt(topic ?? '');
  if (subject && Number.isInteger(tid)) return <Navigate to={`/practice?subject=${subject}&topic=${tid}`} replace />;
  return <Navigate to={subject ? `/s/${subject}` : '/subjects'} replace />;
}
const STANDALONE = ['/welcome', '/verify'];
/** pages anyone can open, signed in or not: the Play Store links to them */
const OPEN_PAGES = ['/privacy', '/terms', '/delete-account'];

function Gate() {
  const { user } = useAuth();
  const loc = useLocation();
  if (user === undefined) return <div className="splash"><Brand /><Loading /></div>;
  if (OPEN_PAGES.includes(loc.pathname)) {
    // the same tree signed in or out, so the delete page keeps its "done" message after signing out
    return (
      <Suspense fallback={<div className="splash"><Brand /><Loading /></div>}>
        <Routes><Route path="/privacy" element={<Privacy />} /><Route path="/terms" element={<Terms />} /><Route path="/delete-account" element={<DeleteAccount />} /></Routes>
      </Suspense>
    );
  }
  if (!user) {
    // the public home page, for visitors and search engines
    if (loc.pathname === '/') return <Landing />;
    if (isPublic(loc.pathname)) {
      return (
        <Routes>
          <Route path="/q/:id" element={<PublicQuestion />} />
          <Route path="/pyq" element={<PublicBrowse />} />
          <Route path="/pyq/:subject" element={<PublicBrowse />} />
          <Route path="/pyq/:subject/:topic" element={<PublicBrowse />} />
          <Route path="*" element={<Navigate to="/pyq" replace />} />
        </Routes>
      );
    }
    if (AUTH_PATHS.includes(loc.pathname)) {
      return <Routes><Route path="/login" element={<Login />} /><Route path="/signup" element={<Signup />} /><Route path="/forgot" element={<Forgot />} /></Routes>;
    }
    return <Navigate to="/login" replace state={{ next: loc.pathname + loc.search }} />;
  }
  if (AUTH_PATHS.includes(loc.pathname)) return <Navigate to="/" replace />;
  if (STANDALONE.includes(loc.pathname)) {
    return <Routes><Route path="/welcome" element={<Welcome />} /><Route path="/verify" element={<Verify />} /></Routes>;
  }
  return (
    <ChromeProvider>
      <Shell>
        <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/subjects" element={<Subjects />} />
          <Route path="/s/:slug" element={<SubjectPage />} />
          <Route path="/q/:id" element={<PublicToApp />} />
          <Route path="/pyq" element={<PublicToApp />} />
          <Route path="/pyq/:subject" element={<PublicToApp />} />
          <Route path="/pyq/:subject/:topic" element={<PublicToApp />} />
          <Route path="/resources" element={<Resources />} />
          <Route path="/resources/constitution/:view?/:id?" element={<Constitution />} />
          <Route path="/resources/:slug" element={<Resources />} />
          <Route path="/practice" element={<Practice />} />
          <Route path="/quiz/new" element={<QuizSetup />} />
          <Route path="/quiz/smart" element={<Navigate to="/quiz/new?type=smart" replace />} />
          <Route path="/paper" element={<PaperPage />} />
          <Route path="/quiz/:id" element={<QuizPage />} />
          <Route path="/notebook" element={<Notebook />} />
          <Route path="/heatmap" element={<Heatmap />} />
          <Route path="/forum" element={<Forum />} />
          <Route path="/forum/t/:id" element={<ForumThread />} />
          <Route path="/forum/mod" element={<ForumMod />} />
          <Route path="/u/:username" element={<Person />} />
          <Route path="/friends" element={<Friends />} />
          <Route path="/challenge/:id" element={<ChallengePage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="*" element={<p className="muted">Page not found.</p>} />
        </Routes>
        </Suspense>
      </Shell>
    </ChromeProvider>
  );
}

export default function App() {
  return <AuthProvider><Suspense fallback={<div className="splash"><Brand /><Loading /></div>}><Gate /></Suspense></AuthProvider>;
}
