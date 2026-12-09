import { useEffect, useRef, useState, Suspense, lazy } from 'react'
import { BrowserRouter, Routes, Route, Link, Outlet, useLocation, useNavigate, Navigate } from 'react-router-dom'
import { UserProvider, useUser } from './contexts/UserContext'
import { SettingsProvider } from './contexts/SettingsContext'
import { I18nProvider } from './i18n/I18nContext'
import { useT } from './i18n/I18nContext'
import { FeedbackPanel } from './components/FeedbackPanel'
import NotificationBell from './components/NotificationBell'
import ErrorBoundary from './components/ErrorBoundary'
import RequireAuth from './components/RequireAuth'
import ScrollToTop from './components/ScrollToTop'
import SetUsernameModal from './components/SetUsernameModal'
import OnboardingModal from './components/OnboardingModal'
import { isOnboardingActive, subscribeOnboarding } from './utils/onboardingBus'
import PollinationsCoachPrompt from './components/PollinationsCoachPrompt'
import api from './services/api'
import { usePuter } from './hooks/usePuter'
import {
  BookOpen,
  Building2,
  Crown,
  DoorOpen,
  History,
  House,
  MoreHorizontal,
  Puzzle,
  Swords,
  Trophy,
  UserRound,
  UsersRound,
  ShieldCheck,
} from 'lucide-react'
import { safeGet, safeSet } from './utils/safeStorage'
import './App.css'

const Home = lazy(() => import('./pages/Home'))
const Login = lazy(() => import('./pages/Login'))
const Play = lazy(() => import('./pages/Play'))
const OnlinePlay = lazy(() => import('./pages/OnlinePlay'))
const GameHistory = lazy(() => import('./pages/GameHistory'))
const GameReview = lazy(() => import('./pages/GameReview'))
const Subscription = lazy(() => import('./pages/Subscription'))
const Game = lazy(() => import('./pages/Game'))
const Settings = lazy(() => import('./pages/Settings'))
const Terms = lazy(() => import('./pages/Terms'))
const Privacy = lazy(() => import('./pages/Privacy'))
const Changelog = lazy(() => import('./pages/Changelog'))
const Landing = lazy(() => import('./pages/Landing'))
const VerifyEmail = lazy(() => import('./pages/VerifyEmail'))
const Puzzles = lazy(() => import('./pages/Puzzles'))
const Openings = lazy(() => import('./pages/Openings'))
const Friends = lazy(() => import('./pages/Friends'))
const Clubs = lazy(() => import('./pages/Clubs'))
const Leaderboard = lazy(() => import('./pages/Leaderboard'))
const More = lazy(() => import('./pages/More'))
const BotBuilder = lazy(() => import('./pages/BotBuilder'))
const Admin = lazy(() => import('./pages/Admin'))
const NotFound = lazy(() => import('./pages/not-found'))

function getTitle(path) {
  if (path.startsWith('/online/') || path.startsWith('/game/')) return 'Online Play'
  if (path === '/home') return 'Home'
  if (path === '/play') return 'Play'
  if (path === '/online') return 'Online Play'
  if (path === '/history') return 'Game History'
  if (path === '/settings') return 'Settings'
  if (path === '/subscription') return 'Subscription'
  if (path === '/terms') return 'Terms of Service'
  if (path === '/privacy') return 'Privacy Policy'
  if (path === '/changelog') return 'Changelog'
  if (path === '/puzzles' || path === '/lessons') return 'Puzzles'
  if (path === '/openings') return 'Openings'
  if (path === '/friends') return 'Friends'
  if (path === '/clubs') return 'Clubs'
  if (path === '/leaderboard') return 'Leaderboard'
  if (path === '/more') return 'More'
  if (path === "/admin") return "Admin"
  if (path === '/admin/bots') return 'Bot Builder'
  return 'PlayChess'
}

function RequireAdmin({ children }) {
  const t = useT();
  const { user, isLoading } = useUser()
  // While the session is still loading we can't tell admins from guests;
  // render the route fallback instead of bouncing a real admin to home.
  if (isLoading) return <RouteFallback />
  if (!user?.isAdmin) return <Navigate to="/" replace />
  return children
}

function LessonsRedirect() {
  const t = useT();
  const location = useLocation()
  return <Navigate to={`/puzzles${location.search}`} replace />
}

/**
 * App chrome around the routed pages: desktop sidebar, mobile header, and the
 * mobile bottom navigation. Hidden entirely on game routes so boards get the
 * full screen. Online play is reached through the Play tab, not from here.
 *
 * @param {object} [props]
 * @param {boolean} [props.isGameRoute] - Suppress the chrome for full-screen games.
 */
function AppHeader({ isGameRoute = false }) {
  const location = useLocation()
  const { isOnline, isLoggedIn, user, logout } = useUser()
  const navigate = useNavigate()
  const t = useT()
  const currentPath = location.pathname.startsWith('/online/') ? '/online' : location.pathname
  const isLanding = location.pathname === '/'

  if (isLanding) return null
  if (isGameRoute) return null

  return (
    <>
      {/* Sidebar for Desktop */}
      <aside className="sidebar-nav">
        <div className="sidebar-content">
          <div className="sidebar-brand-row">
            <Link to="/home" className="sidebar-logo" aria-label={t("PlayChess home")}>
              <span className="logo-mark">
                <Crown size={17} />
              </span>
              <span className="logo-text">{t("PlayChess")}</span>
            </Link>
            <NotificationBell />
          </div>

          <div className="sidebar-links" aria-label={t("Desktop navigation")}>
            <Link to="/home" className={`sidebar-item ${currentPath === '/home' ? 'active' : ''}`}>
              <span className="sidebar-icon"><House size={17} /></span>
              <span className="sidebar-label">{t("Home")}</span>
            </Link>
            <Link to="/play" className={`sidebar-item ${currentPath === '/play' ? 'active' : ''}`}>
              <span className="sidebar-icon"><Swords size={17} /></span>
              <span className="sidebar-label">{t("Play")}</span>
            </Link>
            <Link to="/puzzles" className={`sidebar-item ${currentPath === '/puzzles' || currentPath === '/lessons' ? 'active' : ''}`}>
              <span className="sidebar-icon"><Puzzle size={17} /></span>
              <span className="sidebar-label">{t("Puzzles")}</span>
            </Link>
            <Link to="/openings" className={`sidebar-item ${currentPath === '/openings' ? 'active' : ''}`}>
              <span className="sidebar-icon"><BookOpen size={17} /></span>
              <span className="sidebar-label">{t("Openings")}</span>
            </Link>
            <Link to="/friends" className={`sidebar-item ${currentPath === '/friends' ? 'active' : ''}`}>
              <span className="sidebar-icon"><UsersRound size={17} /></span>
              <span className="sidebar-label">{t("Friends")}</span>
            </Link>
            <Link to="/clubs" className={`sidebar-item ${currentPath === '/clubs' ? 'active' : ''}`}>
              <span className="sidebar-icon"><Building2 size={17} /></span>
              <span className="sidebar-label">{t("Clubs")}</span>
            </Link>
            <Link to="/leaderboard" className={`sidebar-item ${currentPath === '/leaderboard' ? 'active' : ''}`}>
              <span className="sidebar-icon"><Trophy size={17} /></span>
              <span className="sidebar-label">{t("Leaderboard")}</span>
            </Link>
            <Link to="/history" className={`sidebar-item ${currentPath === '/history' ? 'active' : ''}`}>
              <span className="sidebar-icon"><History size={17} /></span>
              <span className="sidebar-label">{t("Archive")}</span>
            </Link>
            {user?.isAdmin && (
              <Link to="/admin" className={`sidebar-item ${currentPath === '/admin' ? 'active' : ''}`}>
                <span className="sidebar-icon"><ShieldCheck size={17} /></span>
                <span className="sidebar-label">{t("Admin")}</span>
              </Link>
            )}
          </div>

          <div className="sidebar-footer">
            {isLoggedIn ? (
              <div className="user-profile-mini">
                <div className="user-info">
                   <span className="username">{user.username}</span>
                   <span className="elo">{user.elo}</span>
                </div>
                <button onClick={logout} className="sidebar-logout" title={t("Logout")} aria-label={t("Log out")}>
                  <DoorOpen size={16} />
                </button>
              </div>
            ) : (
              <button onClick={() => navigate('/login')} className="sidebar-login">{t("Log In")}</button>
            )}
            {!isOnline && <span className="offline-badge">{t("Offline")}</span>}
            <Link to="/settings" className={`sidebar-item ${currentPath === '/settings' ? 'active' : ''}`} title={t("Settings")}>
              <span className="sidebar-icon"><UserRound size={17} /></span>
              <span className="sidebar-label">{t("Settings")}</span>
            </Link>
          </div>
        </div>
      </aside>

      {/* Top Mobile Header */}
      <header className="mobile-header">
        <Link to="/" className="app-logo" aria-label={t("PlayChess home")}>
          <span className="app-logo-mark" aria-hidden="true">
            <Crown size={15} />
          </span>
          <span className="app-logo-text">{t("PlayChess")}</span>
        </Link>
        <h1 className="page-title">{t(getTitle(location.pathname))}</h1>
        <NotificationBell />
      </header>

      {/* Bottom Mobile Navigation */}
      <nav className={`bottom-nav ${user?.isAdmin ? "bottom-nav-with-admin" : ""}`} aria-label={t("Mobile navigation")}>
        <Link
          to="/home"
          className={`nav-item ${currentPath === '/home' ? 'active' : ''}`}
          aria-current={currentPath === '/home' ? 'page' : undefined}
        >
          <span className="nav-icon" aria-hidden="true"><House /></span>
          <span>{t("Home")}</span>
        </Link>
        <Link
          to="/play"
          className={`nav-item ${currentPath === '/play' ? 'active' : ''}`}
          aria-current={currentPath === '/play' ? 'page' : undefined}
        >
          <span className="nav-icon" aria-hidden="true"><Swords /></span>
          <span>{t("Play")}</span>
        </Link>
        {user?.isAdmin && (
          <Link
            to="/admin"
            className={`nav-item ${currentPath === '/admin' ? 'active' : ''}`}
            aria-current={currentPath === '/admin' ? 'page' : undefined}
          >
            <span className="nav-icon" aria-hidden="true"><ShieldCheck /></span>
            <span>{t("Admin")}</span>
          </Link>
        )}
        <Link
          to="/more"
          className={`nav-item ${currentPath === '/more' ? 'active' : ''}`}
          aria-current={currentPath === '/more' ? 'page' : undefined}
        >
          <span className="nav-icon" aria-hidden="true"><MoreHorizontal /></span>
          <span>{t("More")}</span>
        </Link>
      </nav>
    </>
  )
}

function PuterCheck() {
  const { isReady } = usePuter();
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isReady && import.meta.env.DEV) {
      console.log('✅ Puter.js loaded successfully');
    }
  }, [isReady]);
  return null;
}

function RouteFallback() {
  const t = useT();
  return <div className="loading-screen"><div className="spinner"></div></div>
}

function GlobalVerificationGuard() {
  const { isAwaitingVerification } = useUser();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (isAwaitingVerification && location.pathname !== '/verify-email' && !location.pathname.startsWith('/auth/')) {
      navigate('/verify-email', { replace: true });
    }
  }, [isAwaitingVerification, location.pathname, navigate]);
  return null;
}

export function PollinationsCoachGate() {
  const t = useT();
  const { user, token, isLoggedIn, isLoading } = useUser();
  const [showPrompt, setShowPrompt] = useState(false);
  const [mode, setMode] = useState('connect');
  const [coachError, setCoachError] = useState(null);
  const [checked, setChecked] = useState(false);
  // The first-run tour takes the floor: the coach prompt must not render
  // while the tour is up. showPrompt/coachError keep their values during the
  // tour so a prompt the OAuth error path raised mid-tour still appears once
  // the tour closes.
  const [onboardingActive, setOnboardingActive] = useState(isOnboardingActive());

  useEffect(() => subscribeOnboarding(setOnboardingActive), []);

  // The Pollinations OAuth callback redirects back with ?coach_error=...
  // Show it in the connect prompt so a failed connection is not silently lost.
  useEffect(() => {
    if (window.location.search.includes('coach_error=')) {
      const url = new URL(window.location.href);
      const coachErrorParam = url.searchParams.get('coach_error');
      url.searchParams.delete('coach_error');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      if (coachErrorParam) {
        setCoachError(`Pollinations connection failed: ${coachErrorParam}`);
        setMode('connect');
        setShowPrompt(true);
      }
    }
  }, []);

  const localKey = isLoggedIn && user?.username ? `pollinationsCoachPromptSeen:${user.username}` : 'pollinationsCoachPromptSeen';

  useEffect(() => {
    if (isLoading || checked || onboardingActive) return;
    let cancelled = false;
    async function checkPrompt() {
      try {
        const localSeen = safeGet(localKey);
        if (localSeen) { if (!cancelled) setChecked(true); return; }
        if (isLoggedIn && user?.username && token) {
          const settings = await api.getUserSettings(user.username, token);
          const seen = Boolean(settings?.settings?.pollinationsCoachPromptSeen);
          if (!cancelled && !seen) {
            setMode('connect');
            setShowPrompt(true);
          }
        }
      } catch (error) {
        console.error('[PollinationsCoachGate] Failed to load prompt state:', error);
      } finally {
        if (!cancelled) setChecked(true);
      }
    }
    checkPrompt();
    return () => { cancelled = true; };
  }, [checked, isLoading, isLoggedIn, token, user?.username, localKey, onboardingActive]);

  async function markPromptSeen() {
    safeSet(localKey, 'true');
    try {
      if (isLoggedIn && user?.username && token) {
        const current = await api.getUserSettings(user.username, token);
        await api.updateUserSettings(user.username, {
          ...(current?.settings || {}),
          pollinationsCoachPromptSeen: true,
        }, token);
      }
    } catch (error) {
      console.error('[PollinationsCoachGate] Failed to persist prompt state to API:', error);
    }
    setShowPrompt(false);
  }

  useEffect(() => {
    if (!user?.username || !token || !window.location.search.includes('coach_connected=1')) return;
    markPromptSeen().finally(() => {
      const url = new URL(window.location.href);
      url.searchParams.delete('coach_connected');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    });
  }, [token, user?.username]);

  // Render-time gate (the effect above also holds the first-run check): even
  // a prompt raised while the tour is up stays invisible until the tour ends.
  if (!showPrompt || onboardingActive) return null;

  return (
    <PollinationsCoachPrompt mode={mode} onConnected={markPromptSeen} bannerError={coachError} />
  );
}

function AppShell() {
  const t = useT();
  const location = useLocation();
  const isGameRoute = location.pathname.startsWith('/game/') ||
                     (location.pathname.startsWith('/online/') && location.pathname.length > 8);
  const mainRef = useRef(null);
  // The first path segment rather than the full path: moving between two
  // online games or two reviews should not flash the page.
  const section = location.pathname.split('/')[1] || '';
  const lastSectionRef = useRef(section);
  const routeAnimationRef = useRef(null);

  useEffect(() => {
    if (section === lastSectionRef.current) return;
    lastSectionRef.current = section;
    const el = mainRef.current;
    if (!el || typeof el.animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    routeAnimationRef.current?.cancel();
    // Opacity only: `main` is the scroll container, so transforming it would
    // make it a containing block for fixed overlays mid-navigation.
    routeAnimationRef.current = el.animate(
      [{ opacity: 0.35 }, { opacity: 1 }],
      { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }, [section]);

  return (
    <div className={`app ${isGameRoute ? 'hide-bottom-nav' : ''}`}>
      <ScrollToTop />
      <AppHeader isGameRoute={isGameRoute} />
      <main ref={mainRef}>
        <Suspense fallback={<RouteFallback />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}

/**
 * Root application component. Wraps the app shell in providers and a router.
 * Accepts an explicit `Router` and `routerProps` so server rendering (a
 * StaticRouter carrying the request location) and client rendering
 * (BrowserRouter) share the same route tree. `initialUser` seeds the session
 * provider on the server when the renderer validated the request's session;
 * on the client the same payload arrives through window.__SSR_USER__.
 */
export default function App({ Router = BrowserRouter, routerProps = {}, initialUser } = {}) {
  const t = useT();
  return (
    <>
      <PuterCheck />
      <ErrorBoundary>
        <UserProvider initialUser={initialUser}>
          <SettingsProvider>
            <I18nProvider>
            <Router {...routerProps}>
              <SetUsernameModal />
              <OnboardingModal />
              <PollinationsCoachGate />
              <GlobalVerificationGuard />
              <Routes>
                <Route path="/" element={<Suspense fallback={<RouteFallback />}><Landing /></Suspense>} />
                <Route path="/login" element={<Suspense fallback={<RouteFallback />}><Login /></Suspense>} />
                <Route path="/signup" element={<Navigate to="/login?mode=signup" replace />} />
                <Route path="/verify-email" element={<Suspense fallback={<RouteFallback />}><VerifyEmail /></Suspense>} />
                <Route element={<AppShell />}>
                  <Route path="/home" element={<Home />} />
                  <Route path="/play" element={<Play />} />
                  <Route path="/online" element={<OnlinePlay />} />
                  <Route path="/online/:gameId" element={<OnlinePlay />} />
                  <Route path="/game/:gameId" element={<Game />} />
                  <Route path="/history" element={<RequireAuth fallback={<RouteFallback />}><GameHistory /></RequireAuth>} />
                  <Route path="/review/:gameCode" element={<Suspense fallback={<RouteFallback />}><GameReview /></Suspense>} />
                  <Route path="/settings" element={<Settings />} />
                  <Route path="/subscription" element={<Suspense fallback={<RouteFallback />}><Subscription /></Suspense>} />
                  <Route path="/terms" element={<Suspense fallback={<RouteFallback />}><Terms /></Suspense>} />
                  <Route path="/privacy" element={<Suspense fallback={<RouteFallback />}><Privacy /></Suspense>} />
                  <Route path="/changelog" element={<Changelog />} />
                  <Route path="/puzzles" element={<RequireAuth fallback={<RouteFallback />}><Suspense fallback={<RouteFallback />}><Puzzles /></Suspense></RequireAuth>} />
                  <Route path="/openings" element={<Suspense fallback={<RouteFallback />}><Openings /></Suspense>} />
                  <Route path="/lessons" element={<LessonsRedirect />} />
                  <Route path="/friends" element={<RequireAuth fallback={<RouteFallback />}><Suspense fallback={<RouteFallback />}><Friends /></Suspense></RequireAuth>} />
                  <Route path="/clubs" element={<RequireAuth fallback={<RouteFallback />}><Suspense fallback={<RouteFallback />}><Clubs /></Suspense></RequireAuth>} />
                  <Route path="/leaderboard" element={<Suspense fallback={<RouteFallback />}><Leaderboard /></Suspense>} />
                  <Route path="/more" element={<More />} />
                  <Route path="/admin" element={<Suspense fallback={<RouteFallback />}><RequireAdmin><Admin /></RequireAdmin></Suspense>} />
                  <Route path="/admin/bots" element={<Suspense fallback={<RouteFallback />}><RequireAdmin><BotBuilder /></RequireAdmin></Suspense>} />
                </Route>
                <Route path="*" element={<Suspense fallback={<RouteFallback />}><NotFound /></Suspense>} />
              </Routes>
              <FeedbackPanel />
            </Router>
            </I18nProvider>
          </SettingsProvider>
        </UserProvider>
      </ErrorBoundary>
    </>
  )
}
