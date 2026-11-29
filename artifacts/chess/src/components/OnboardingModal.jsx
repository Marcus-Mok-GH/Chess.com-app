import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Swords, Puzzle, Trophy } from 'lucide-react';
import { useUser } from '../contexts/UserContext';
import { useT } from '../i18n/I18nContext';
import { setOnboardingActive } from '../utils/onboardingBus';
import './OnboardingModal.css';

const STORAGE_KEY = 'playchess:onboarding-v1';

const FOCUSABLE_SELECTOR =
  'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** Routes where an onboarding tour makes no sense (auth and legal pages). */
function isPublicPath(pathname) {
  return /^\/(login|signup|verify-email|terms|privacy)(\/|$)/.test(pathname || '');
}

function readSeenFlag() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSeenFlag() {
  try {
    window.localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // Private mode may block storage; the tour then shows every visit,
    // which is annoying but never blocking — every step is skippable.
  }
}

const STEPS = [
  {
    icon: Trophy,
    title: 'Welcome to PlayChess',
    body: 'Play bots or real opponents, train with puzzles, and track your rating — all in one place. This quick tour shows you around.',
  },
  {
    icon: Swords,
    title: 'Play your way',
    body: 'Challenge Stockfish-powered bots at any strength, or queue up for a ranked online game in the time control you choose.',
  },
  {
    icon: Puzzle,
    title: 'Train and improve',
    body: 'Sharpen tactics with daily puzzles, explore openings, review your games, and meet the community in clubs and the leaderboard.',
  },
];

export default function OnboardingModal() {
  const t = useT();
  const { user, isLoading } = useUser();
  const location = useLocation();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(false);
  // When storage is blocked the seen flag cannot persist; this marker keeps
  // the tour dismissed for this component's lifetime so route changes
  // mid-session cannot resurrect it. A fresh page visit shows it again.
  const dismissedForLifetime = useRef(false);
  const dialogRef = useRef(null);

  useEffect(() => {
    // Decide after mount so server rendering and the first client render
    // agree (both render nothing), and localStorage is only touched client-side.
    if (isLoading) return undefined;
    if (!user || user.needsUsername || isPublicPath(location.pathname)) {
      setVisible(false);
      return undefined;
    }
    setVisible(!dismissedForLifetime.current && !readSeenFlag());
    return undefined;
  }, [user, isLoading, location.pathname]);

  // Tell the rest of the app (the coach gate) to hold its own first-run
  // prompts until the tour is dismissed.
  useEffect(() => {
    setOnboardingActive(visible);
    return () => setOnboardingActive(false);
  }, [visible]);

  // Modal focus management: focus the dialog itself when it opens (screen
  // readers announce its name without arming an action button), and hand
  // focus back to the invoking element when it closes.
  useEffect(() => {
    if (!visible) return undefined;
    const previouslyFocused = document.activeElement;
    dialogRef.current?.focus();
    return () => {
      previouslyFocused?.focus?.();
    };
  }, [visible]);

  if (!visible) return null;

  const finish = (target) => {
    // Set the in-memory marker before navigating so the destination route
    // change cannot re-open the tour while the storage write is failing.
    dismissedForLifetime.current = true;
    writeSeenFlag();
    setVisible(false);
    if (target) navigate(target);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      finish();
      return;
    }
    if (event.key !== 'Tab') return;

    const dialog = dialogRef.current;
    const focusables = dialog ? [...dialog.querySelectorAll(FOCUSABLE_SELECTOR)] : [];
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;

    // Keep Tab cycling inside the dialog: wrap at the edges and pull focus
    // back in if it somehow sits outside the dialog.
    if (!dialog.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }
    const atStart = active === dialog || active === first;
    const atEnd = active === dialog || active === last;
    if (event.shiftKey && atStart) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && atEnd) {
      event.preventDefault();
      first.focus();
    }
  };

  const current = STEPS[step];
  const Icon = current.icon;
  const isLast = step === STEPS.length - 1;

  return (
    <div className="onboarding-overlay">
      <div
        ref={dialogRef}
        className="onboarding-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('Welcome to PlayChess')}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <button type="button" className="onboarding-skip" onClick={() => finish()}>
          {t('Skip')}
        </button>

        <div className="onboarding-icon">
          <Icon size={34} strokeWidth={1.8} />
        </div>

        <h2 className="onboarding-title">{t(current.title)}</h2>
        <p className="onboarding-body">{t(current.body)}</p>

        <div className="onboarding-dots" aria-hidden>
          {STEPS.map((s, i) => (
            <span key={s.title} className={`onboarding-dot${i === step ? ' active' : ''}${i < step ? ' done' : ''}`} />
          ))}
        </div>

        <div className="onboarding-actions">
          {step > 0 ? (
            <button type="button" className="onboarding-btn onboarding-btn--ghost" onClick={() => setStep(step - 1)}>
              {t('Back')}
            </button>
          ) : null}
          {isLast ? (
            <button type="button" className="onboarding-btn onboarding-btn--primary" onClick={() => finish('/play')}>
              {t("Got it — let's play")}
            </button>
          ) : (
            <button type="button" className="onboarding-btn onboarding-btn--primary" onClick={() => setStep(step + 1)}>
              {t('Next')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
